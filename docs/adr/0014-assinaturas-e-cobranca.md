# ADR 0014: Assinaturas e cobrança pelo Mercado Pago

- Situação: proposta (M10)
- Data: 2026-10-30
- Revisado: 2026-12-02, auditoria contra a documentação oficial (seção Auditoria)

## Contexto

O M10 cobra o restaurante: ele escolhe o plano, assina pelo Mercado Pago, e o
acesso muda só quando o pagamento é confirmado por reconsulta à API. As regras
do prompt (`docs/prompts/m10-assinaturas-e-cobranca.md`) valem como requisito.
É o módulo mais sensível: um erro libera ou corta o acesso de um restaurante.

Decisões do John antes de codar (2026-10-30):

1. `data.id` em minúsculas no manifesto do HMAC é obrigatório. O guia do SDK
   pede para passar o valor "cru"; o prompt está certo e o SDK não normaliza.
2. Chamada HTTP direta, sem o SDK: quatro endpoints, e controle total do que
   vai para log e Sentry.
3. Assinatura sem plano do Mercado Pago (`status: "pending"`,
   `external_reference = restaurante_id`). `planos.mp_plano_id` fica anulável
   e sem uso.
4. `teste_termina_em = criado_em + 10 dias`, com backfill. Teste vencido segue
   a mesma régua da inadimplência.
5. Dois planos provisórios: Básico, 10 mesas, R$ 99; Pro, 30 mesas, R$ 149.
6. Inadimplência: carência do dia 1 ao 14, inadimplente a partir do dia 15, no
   fuso do restaurante; pagamento reativa.

| Componente                     | Versão                        | Uso                                    |
| ------------------------------ | ----------------------------- | -------------------------------------- |
| API do Mercado Pago            | `https://api.mercadopago.com` | 4 endpoints por `fetch`                |
| SDK `mercadopago` (consultado) | 3.6.1, Node >= 18             | Referência de contratos; não instalado |

## Decisões

### Risco: documentação oficial não conferida ao vivo

Superado em parte pela auditoria de 2026-12-02 (seção Auditoria), que leu a
documentação oficial. Texto original: o domínio `www.mercadopago.com.br` não
abriu na sessão do M10. Os contratos vieram
do código e dos guias do SDK oficial (lista em Fontes). O M10 roda só contra o
Mercado Pago falso. **Antes do piloto**, no sandbox, conferir: criação de
assinatura sem plano com `status: "pending"` e o `init_point` devolvido; os
tópicos e o formato do aviso; se as novas tentativas (a cada 15 minutos) trazem
`ts` novo; e a busca `authorized_payments/search?preapproval_id=`. O roteiro
está no runbook `docs/runbooks/pagamentos.md`.

### Quatro endpoints, por HTTP direto

| Operação               | Endpoint                                             |
| ---------------------- | ---------------------------------------------------- |
| Criar assinatura       | `POST /preapproval` com `X-Idempotency-Key`          |
| Reconsultar assinatura | `GET /preapproval/{id}`                              |
| Reconsultar cobrança   | `GET /authorized_payments/{id}`                      |
| Listar cobranças       | `GET /authorized_payments/search?preapproval_id=...` |

- Tempo máximo por chamada: 8 s na API, 10 s no worker. Sem redirecionamento.
- A resposta passa por Zod. `init_point` só é aceito com `https` e host
  `mercadopago.com` ou `mercadopago.com.br`; outro host é resposta inválida.
- Erro vira `ErroDependenciaExterna` com operação e status HTTP, nunca com o
  corpo nem o token. `404` numa consulta vira "não existe" (o evento é
  concluído sem efeito); `401` e `5xx` são falha e a fila tenta de novo.
- Situação desconhecida vira a mais conservadora: assinatura `pendente`,
  cobrança `agendada`. Nenhuma das duas libera acesso.
- O tópico `payment` é gravado e concluído sem efeito: a cobrança da
  assinatura chega por `subscription_authorized_payment`, que traz o
  pagamento embutido. A conciliação cobre o resto.

### Aviso (webhook)

Rota pública `POST /api/v1/webhooks/mercado-pago`, só no host do painel, com
limite de 120 por minuto por IP e corpo de até 16 KB. O corpo nunca é lido.

1. `data.id` da URL em minúsculas.
2. HMAC-SHA256 de `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` com
   `MP_WEBHOOK_SECRET`, comparado em tempo constante com o `v1` do
   `x-signature`. Faltando `ts` ou `v1`, ou fora do formato: 401. Faltando
   `data.id` ou `x-request-id`, o campo sai do manifesto e a validação segue,
   como manda a documentação. Sem `x-request-id`, a chave do evento é tirada
   do próprio `x-signature`.
3. Assinatura inválida: 401, nada gravado. Um contador no Redis por origem
   mascarada (janela de 15 minutos) dispara **um** alerta
   `PAGAMENTO_AVISO_ASSINATURA_INVALIDA` ao chegar a 10, com a origem e a
   contagem, sem corpo nem cabeçalhos.
4. Grava em `eventos_pagamento` por `app.registrar_evento_pagamento`, única
   por `(provedor, x_request_id)`; repetido devolve o mesmo evento.
5. Enfileira `processar-evento-pagamento` (id do job `evento-<id>`) com espera
   máxima de 300 ms. Com o Redis fora, o aviso fica gravado, o adiamento vai
   para o Sentry e a resposta é 200 do mesmo jeito. A conciliação reprocessa.
6. Responde 200. Medido nos testes: abaixo de 1 s com e sem Redis (o limite
   do Mercado Pago é 22 s).

Tolerância do `ts`: janela configurável (`MP_TOLERANCIA_DO_AVISO_MIN`, padrão
10 min) contra o horário de recebimento, para frente e para trás. Fora dela:
401 `PAGAMENTO_AVISO_FORA_DO_PRAZO` e alerta no Sentry na hora, com a origem
mascarada. A documentação diz que o `ts` está em milissegundos, mas o exemplo
da mesma página (`ts=1704908010`) está em segundos. Aceitamos os dois: valor
acima de 10^12 é milissegundo. O sandbox confirma o formato e se as novas
tentativas trazem `ts` novo (se não trouxerem, a janela recusa a terceira
tentativa em diante, e a conciliação diária cobre).

### Processamento no worker: três passos

1. Transação curta (`comSistema`): marca `em_processamento_em` e soma
   `tentativas`, só se `processado_em` é nulo. Devolve tópico e recurso.
2. Fora de transação: reconsulta no Mercado Pago. Para cobrança, consulta a
   cobrança e depois a assinatura dela, para ter o `external_reference`.
3. Transação curta (`comRestaurante(external_reference)`): trava a linha do
   restaurante e a da assinatura (`FOR UPDATE`), decide e aplica.

Depois, outra transação curta marca `processado_em`. Se o processo cair entre
o passo 3 e essa marca, o reprocessamento não muda nada.

- O `external_reference` precisa ser um UUID e a assinatura precisa existir
  naquele restaurante. Sem isso, nada é aplicado: referência que não é UUID é
  reportada e concluída; assinatura ainda não gravada (corrida com a criação)
  lança erro e a fila tenta de novo, até 8 vezes. Esgotadas as tentativas, o
  evento guarda `PAGAMENTO_PROCESSAR_TENTATIVAS_ESGOTADAS` e fica para a
  conciliação.
- A decisão é uma função pura (`decidirPelaConsulta`): compara a assinatura e
  as cobranças guardadas com as consultadas e devolve nulo se nada mudou.
  Só então o repositório grava e insere na outbox `AssinaturaAlterada` e
  `RestauranteSituacaoAlterada`. Dois avisos do mesmo pagamento, com
  `x-request-id` diferentes, mudam a assinatura uma vez.
- Há teste que força lentidão na reconsulta e confere em `pg_stat_activity`
  que nenhuma conexão do worker fica `idle in transaction`, com um controle
  positivo para provar que a consulta enxerga uma transação aberta.

### Acesso pago e régua da inadimplência

- Cada cobrança paga cobre um mês a partir do vencimento (`debit_date`).
  `assinaturas.pago_ate` é o fim da maior cobertura.
- Vencimento do acesso = o maior entre `teste_termina_em` e `pago_ate`.
- Dia de atraso conta por data de calendário no fuso do restaurante: o dia
  em que o acesso vence é o dia 1.

| Constante (domínio)            | Valor | Efeito                                            |
| ------------------------------ | ----- | ------------------------------------------------- |
| `DIAS_DE_TESTE`                | 10    | `teste_termina_em = criado_em + 10 dias`          |
| `DIA_DA_CARENCIA`              | 1     | `carencia`: aviso no painel, pedidos seguem       |
| `DIA_DA_INADIMPLENCIA`         | 15    | `inadimplente`: pedidos suspensos, cardápio no ar |
| `MESES_COBERTOS_POR_PAGAMENTO` | 1     | Cobertura de cada cobrança paga                   |

Os prazos são provisórios e ajustáveis só nessas constantes.

- `podeReceberPedido(situacao)` é falso para `inadimplente` e `cancelado`.
  A tela do cliente que respeita isso é do M11.
- O cardápio nunca sai do ar por inadimplência: `app.resolver_mesa` e
  `app.resolver_cardapio` só recusam `cancelado`. Há teste.
- O M10 nunca põe um restaurante em `cancelado` nem o tira de lá.
- A régua roda no worker por evento (o pagamento reativa na hora) e numa
  rotina diária para quem só venceu.

### Rotinas diárias

| Job                     | Fila         | O que faz                                                                                                                      |
| ----------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `conciliar-cobrancas`   | `rotinas`    | Reenfileira, uma vez por dia, eventos sem `processado_em` com mais de 10 minutos, e um `conciliar-assinatura` por restaurante. |
| `conciliar-assinatura`  | `pagamentos` | Reconsulta a assinatura viva e as cobranças dela e aplica com a mesma decisão do aviso.                                        |
| `aplicar-inadimplencia` | `rotinas`    | Aplica a régua em cada restaurante, com trava, e emite o evento só se a situação mudou.                                        |

A conciliação abre um job por restaurante para que a falha do Mercado Pago num
deles não derrube a rotina e cada um tenha as 8 tentativas da fila
`pagamentos`. Os jobs que chamam o Mercado Pago estão em
`JOBS_EM_TRANSACOES_CURTAS`: o trabalhador não abre transação em volta deles.

A régua diária roda a cada 24 horas a partir do início do worker, então o dia
15 pode ser aplicado com até um dia de atraso. Um pagamento reativa na hora.

### Escolher o plano

- Só o dono escolhe; dono e gerente veem a situação e o histórico.
- Exige `Idempotency-Key` (UUID) na nossa API. Ela não vai mais ao Mercado
  Pago: a referência do `POST /preapproval` não documenta o header
  `X-Idempotency-Key` (o SDK o envia em toda chamada, mas não inventamos
  comportamento da API). Quem impede a assinatura duplicada é a linha em
  criação (seção Auditoria). Com uma assinatura pendente, todo pedido novo,
  do mesmo plano ou de outro, cancela a pendente no Mercado Pago antes de
  criar a nova (seção "Correção da trava"). Assinatura autorizada ou pausada
  recusa a troca (suporte, por enquanto).
- O e-mail do pagador precisa ser o da conta Mercado Pago de quem paga: sem
  plano, o Mercado Pago confere se o e-mail informado é o do pagador e recusa
  o pagamento se não for (referência do `POST /preapproval`). A tela sugere o
  e-mail de login como valor inicial (função `app.email_do_usuario`, que
  recebe o resumo da sessão e não um id; ver "Correção da trava"), com o
  aviso "precisa ser o e-mail da sua conta Mercado Pago". O e-mail fica
  gravado só na linha em criação e é apagado quando ela se resolve ou é
  abandonada. Nunca vai para log nem para o Sentry.
- O limite de mesas (`ObterLimiteDeMesas`) é o do plano quando a assinatura
  está autorizada; em teste ou com assinatura pendente, `LIMITE_MESAS_TESTE`
  (30). O caso de uso do M08 não mudou.

### Banco

- `planos`: semeados em `0012_planos_provisorios.sql` por upsert em `codigo`.
  Trocar preço é uma migração nova igual a ela.
- `assinaturas` e `cobrancas`: tabelas de restaurante, PK composta, RLS
  forçado, só `SELECT`, `INSERT` e `UPDATE` para `app_runtime`. Uma assinatura
  não cancelada por restaurante (índice único parcial). `mp_assinatura_id` e
  `mp_cobranca_id` são únicos.
- `eventos_pagamento`: tabela de sistema sem `restaurante_id` (o aviso chega
  antes de sabermos de quem é). Política `USING (true)` só para `app_sistema`;
  o `app_runtime` não tem permissão nenhuma. O `app_sistema` tem `SELECT` e
  `UPDATE` só nas colunas de processamento.
- Divergência do ADR 0006, para menos: ele previa `assinaturas` e `cobrancas`
  também para o `app_sistema`. Não foi preciso. A rotina lista ids pela função
  `app.listar_restaurantes_para_cobranca` (só ids, em páginas) e lê cada
  restaurante por `comRestaurante()`.
- Backfill de `teste_termina_em`: o dono da tabela passa pela RLS forçada, então
  a migração desliga o `FORCE` só dentro da própria transação, atualiza e
  religa. A coluna passou a `NOT NULL` com padrão de 10 dias.

### Segredos e o Mercado Pago falso

- `MP_ACCESS_TOKEN` (API e worker) e `MP_WEBHOOK_SECRET` (API), por ambiente,
  fora do repositório. `URL_MERCADO_PAGO` aponta para outro endereço só com
  `APP_ENV=local`; fora disso, o ambiente recusa subir.
- Divergência do prompt: o Mercado Pago falso não é um adaptador em memória
  atrás da porta, e sim um servidor HTTP em `127.0.0.1`
  (`criarMercadoPagoFalso`, `pnpm mp:falso`). API e worker são processos
  separados e precisam ver o mesmo estado, e assim o adaptador HTTP real (Zod,
  tempo máximo, erros) é exercitado nos testes e no e2e. Não há rede externa.
  O falso também assina e envia o aviso, como o Mercado Pago faria.
- Nada de token, segredo, `x-signature`, corpo do aviso ou e-mail vai para log
  ou Sentry: o log HTTP registra só método e rota; a limpeza oculta chaves com
  `token`, `secret`, `signature` e `email`; os erros do adaptador não levam
  corpo. Há teste que lê o log da API depois de um aviso e de uma assinatura.

## Auditoria contra a documentação oficial (2026-12-02)

A página do Mercado Pago abriu nesta sessão. O que ela diz e o que mudou:

| Item da documentação                                       | Como estava                            | O que mudou                                                                                                                                                                                                  | Teste                                                                    |
| ---------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Campo ausente (`data.id`, `x-request-id`) sai do manifesto | Recusava com 401                       | Monta o manifesto sem o campo                                                                                                                                                                                | `verificador-de-avisos.test.ts`: manifesto sem `id:` e sem `request-id:` |
| `ts` e `v1` obrigatórios                                   | Já recusava; `v1` sem conferir formato | `v1` precisa ser hex de 64                                                                                                                                                                                   | `recusa v1 fora do formato hex`                                          |
| Comparação                                                 | Tempo constante, com tamanho           | Sem mudança                                                                                                                                                                                                  | `aceita a assinatura certa`                                              |
| `data.id` da query, em minúsculas                          | Já fazia                               | Sem mudança                                                                                                                                                                                                  | `data.id em maiúsculas é normalizado` (API)                              |
| Tolerância do `ts`                                         | Não havia                              | Janela de 10 min, segundos e milissegundos, 401 com alerta                                                                                                                                                   | `tolerância de tempo do ts`; `ts de 11 minutos atrás` (API)              |
| Responder 200 em até 22 s                                  | Já respondia sem chamar o Mercado Pago | Sem mudança                                                                                                                                                                                                  | `com ele fora, responde 200`; `aviso com o Redis fora`                   |
| Renovação do segredo                                       | Um segredo só                          | `MP_WEBHOOK_SECRET_ANTERIOR` vale durante a troca                                                                                                                                                            | `troca do segredo` (verificador e API)                                   |
| Reconsulta confere o conteúdo                              | Só `external_reference` e o ID         | Também valor do plano, moeda `BRL` e `collector_id` igual a `MP_ID_DA_CONTA`; divergência não aplica, marca `eventos_pagamento.suspeita` e alerta `PAGAMENTO_PROCESSAR_CONSULTA_SUSPEITA` sem dados pessoais | `a reconsulta confere o conteúdo` (cada divergência)                     |
| Ambiente coerente                                          | Não havia                              | O `collector_id` da conta de teste é outro: o teste não ativa produção, sem depender do `live_mode` do corpo                                                                                                 | `outra conta recebedora (ou o ambiente de teste)`                        |
| `payer_email` precisa ser o do pagador                     | Campo livre na tela                    | Sugere o login, com aviso                                                                                                                                                                                    | `plano.e2e.ts`                                                           |
| `X-Idempotency-Key` no `POST /preapproval`                 | Enviado                                | Removido: não documentado                                                                                                                                                                                    | `gateway-mercado-pago.test.ts`                                           |

### Assinatura em criação

1. Antes do `POST /preapproval`, numa transação curta, grava uma linha em
   `assinaturas_em_criacao` com o restaurante, o plano e o `payer_email`. Há no
   máximo uma aberta por restaurante (índice único parcial): um segundo pedido
   ao mesmo tempo recebe 409 `ASSINATURA_ESCOLHER_EM_ANDAMENTO`.
2. Com a resposta, grava a assinatura e resolve a linha na mesma transação,
   apagando o e-mail.
3. Se essa gravação falhar, a conciliação diária procura as linhas abertas
   pelo filtro documentado `payer_email` do `GET /preapproval/search` e só
   liga a que tem o nosso `external_reference`, a nossa conta, `BRL` e o valor
   do plano. Achou, liga (uma vez só: a gravação é idempotente pelo ID).
   Não achou em 48 h, marca a linha como abandonada e apaga o e-mail.
4. Um pedido novo do dono, com uma linha aberta há mais de 2 min, primeiro
   tenta resolvê-la do mesmo jeito; se não achar nada, abandona e segue.
5. Um aviso de assinatura com um ID que não guardamos só é tentado de novo se
   houver uma criação aberta naquele restaurante (corrida com a gravação). Sem
   isso, é suspeito.

A busca por `external_reference`, pedida no prompt da auditoria, não existe:
os filtros documentados do `GET /preapproval/search` são `q`, `payer_id`,
`payer_email`, `preapproval_plan_id`, `transaction_amount`, `semaphore`,
`status`, `sort`, `offset` e `limit`. Seguimos a documentação.

### Correção da trava e do e-mail (2026-12-03)

O PR da auditoria deixou dois problemas, achados na revisão depois do merge:

1. **Pendente presa.** Com uma assinatura pendente, repetir o mesmo plano
   devolvia o link antigo, com o e-mail que o dono digitou. Com o e-mail
   errado, o Mercado Pago recusa o pagamento, e o dono não tinha como trocar.
   Trocar de plano marcava a pendente como cancelada só no nosso banco: ela
   continuava viva no Mercado Pago, e o dono podia pagar os dois links.
2. **E-mail de qualquer usuário.** `app.email_do_usuario(uuid)` recebia o id
   por parâmetro. Qualquer código com o papel `app_runtime` lia o e-mail de
   qualquer usuário. O teste 5 do catálogo não pegou porque não comparava os
   argumentos do banco com a lista, nem o valor do `search_path`.

Decisões:

- A gestão de assinaturas documenta o cancelamento oficial: `PUT
/preapproval/{id}` com `status` `canceled`, com um "l" só. A leitura devolve
  `cancelled`, com dois; o gateway aceita as duas grafias na leitura. A página
  não diz nada específico sobre cancelar uma pendente; o sandbox confirma.
- Um pedido novo com uma pendente: reconsulta a pendente. Se o Mercado Pago
  diz que ela já não está pendente (foi paga), não cancela, não cria e não
  ativa: responde "Seu pagamento já foi recebido" e o worker aplica pela
  reconsulta de sempre. Se está pendente, cancela no Mercado Pago e só depois
  cria a nova. Se o cancelamento falha, nada é criado e o erro sobe.
- O 409 `ASSINATURA_ESCOLHER_EM_ANDAMENTO` vale só para uma linha em criação
  de menos de 2 min, que é a chamada ao Mercado Pago em curso. Uma linha mais
  antiga é resolvida pela busca do e-mail (ligada) ou abandonada, e o pedido
  segue. Antes, uma linha ligada pela busca ainda devolvia 409.
- A conciliação diária reconsulta até 5 assinaturas do restaurante (as mais
  recentes) e alerta `PAGAMENTO_CONCILIAR_DUAS_AUTORIZADAS` se mais de uma
  estiver autorizada com o nosso `external_reference`. O alerta leva só o
  restaurante e os IDs do Mercado Pago.
- Migração `0021`: `app.email_do_usuario(p_hash_sessao text)` devolve o e-mail
  do titular de uma sessão do painel não revogada, achada pelo resumo do
  cookie. Sem o cookie, não há como ler o e-mail de ninguém. O teste 5 agora
  compara os argumentos e exige `search_path=pg_catalog, pg_temp`.

### Pago após cancelamento (2026-12-03)

Uma cobrança aprovada de uma assinatura que está `cancelada` aqui não muda a
assinatura nem o restaurante. A decisão (`decidirSobreCancelada`) só grava a
cobrança em `pagos_apos_cancelamento` (migração `0023`, chave única pelo ID
da cobrança no Mercado Pago, então o segundo aviso não grava de novo) e o
caso de uso alerta `PAGAMENTO_PAGO_APOS_CANCELAMENTO` no Sentry com o
restaurante e os IDs do Mercado Pago, sem e-mail nem nome. Vale para o
webhook e para a conciliação, que agora reconsulta também as cobranças das
outras assinaturas do restaurante. Ativar ou estornar é decisão humana: o
admin vê o caso na tela de cobrança e segue o runbook.

### Notificação de assinatura: a garantia é a conciliação

A página de webhooks se contradiz: lista `subscription_preapproval` e
`subscription_authorized_payment` entre os eventos de "Suas integrações", mas
avisa que essa configuração não vale para assinaturas e manda configurar na
criação. A referência do `POST /preapproval` não tem `notification_url`, então
não enviamos o campo. A mesma página diz que pagamentos com credenciais de
teste não geram notificação.

Por isso, a conciliação diária deixa de ser reserva e passa a ser a garantia
principal: ela consulta, por restaurante, a assinatura guardada
(`GET /preapproval/{id}`), as cobranças e as criações em aberto. Sem nenhum
aviso, uma assinatura paga é ativada em até 24 h (teste
`sem nenhum aviso, a conciliação sozinha ativa a assinatura paga`).

### Só o sandbox confirma

- O formato do `ts` (segundos ou milissegundos) e se as novas tentativas
  trazem `ts` novo.
- Se o aviso de assinatura chega com a configuração de "Suas integrações" e
  vem assinado com o mesmo `x-signature`. **Bloqueia o piloto.**
- Se o `payer_email` diferente da conta de quem paga é mesmo recusado, e com
  qual mensagem.
- Se `collector_id` e `auto_recurring.transaction_amount` vêm como número ou
  texto (o exemplo da referência traz o valor como texto; aceitamos os dois).

## Consequências

- O acesso só muda depois de uma resposta do Mercado Pago. Mercado Pago fora
  atrasa a ativação, mas nunca ativa por engano.
- Um aviso perdido (ou Redis fora, ou que nunca chegou) é recuperado em até
  um dia pela conciliação, que é a garantia principal.
- Uma reconsulta divergente nunca ativa nada: fica marcada no evento e vai ao
  Sentry, e alguém precisa olhar.
- Estorno de um pagamento já aplicado não reduz o acesso já pago no M10: o
  `pago_ate` do restaurante é o maior entre os registrados.
- Troca de plano com assinatura autorizada fica para depois. O cancelamento
  (`PUT /preapproval/{id}`) já existe para a pendente; usar na autorizada
  exige decidir o que acontece com o período já pago.
- Pendência jurídica: nota fiscal de serviço fora do MVP.
- Preços provisórios até a decisão do dono antes do piloto.

## Fontes consultadas

- SDK Node.js oficial, versão 3.6.1, Node >= 18: https://www.npmjs.com/package/mercadopago/v/3.6.1
- Guia de validação de webhook do SDK: https://github.com/mercadopago/sdk-nodejs/blob/master/docs/webhooks.md
- Validador do `x-signature` (manifesto e comparação): https://github.com/mercadopago/sdk-nodejs/blob/master/src/utils/webhook/index.ts
- Assinaturas (`/preapproval`, campos e situações): https://github.com/mercadopago/sdk-nodejs/tree/master/src/clients/preApproval
- Cobranças da assinatura (`/authorized_payments` e busca): https://github.com/mercadopago/sdk-nodejs/tree/master/src/clients/invoice
- Base da API e `X-Idempotency-Key`: https://github.com/mercadopago/sdk-nodejs/blob/master/src/utils/config/index.ts
- Notificações (Checkout API, lida em 2026-12-01): https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/notifications.md
- Webhooks (Point legado, lida em 2026-12-01): https://www.mercadopago.com.br/developers/en/docs/mp-point-legacy/additional-content/your-integrations/notifications/webhooks.md
- Webhooks de assinaturas (lida em 2026-12-01): https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/notifications/webhooks
- Criar assinatura, `POST /preapproval` (lida em 2026-12-01): https://www.mercadopago.com.br/developers/pt/reference/online-payments/subscriptions/create-preapproval/post
- Buscar assinaturas, `GET /preapproval/search` (lida em 2026-12-02): https://www.mercadopago.com.br/developers/pt/reference/online-payments/subscriptions/search-preapproval/get
- Gestão de assinaturas, cancelar com `PUT` e `status` `canceled` (lida em 2026-12-03): https://www.mercadopago.com.br/developers/pt/docs/subscriptions/integration-configuration/subscription-management
- Atualizar assinatura, `PUT /preapproval/{id}` (lida em 2026-12-03; a lista de valores de `status` fica num bloco recolhido que não consegui ler): https://www.mercadopago.com.br/developers/pt/reference/subscriptions/_preapproval_id/put
- Zod, `z.url` com `protocol` e `hostname`: https://zod.dev/api#urls
