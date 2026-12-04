# ADR 0018: Tempo real, fila da equipe e admin da plataforma

- Situação: aceita
- Data: 2026-12-01
- Substitui: [ADR 0017](0017-intermediario-essencial.md)

## Contexto

O intermediário (ADR 0017) entregou tempo real, fila da equipe e um admin
mínimo numa branch separada, com uma trilha de migrações à parte e atalhos
marcados. O John decidiu não seguir mais pelo intermediário: o código entra
na main como definitivo, sem atalhos, e os módulos M13 a M17 seguem o plano.
Nenhum banco fora das máquinas de desenvolvimento rodou a trilha `09NN`.

## Decisões

### Incorporação

- As migrações `0900_intermediario_fila` e `0901_intermediario_admin` viram
  `0016_fila_da_equipe` e `0017_admin_e_convites`, na trilha única. Como nenhum
  banco real rodou a trilha `09NN`, não há migração idempotente nem limpeza de
  `migracoes.aplicadas_intermediario`: o migrador volta a ter uma trilha só.
  Bancos locais que rodaram a trilha `09NN` são recriados
  (`docker compose down -v`).
- As rotas e a composição ficam por módulo, como os demais:
  - rotas: `rotas/fila-painel.ts`, `rotas/tempo-real-mesa.ts` e
    `rotas/plataforma-admin.ts` (com o aceite do convite no painel);
  - fluxo SSE: `http/fluxo-sse.ts`;
  - composição: `composicao/tempo-real.ts` e `composicao/plataforma.ts`.
- O CI volta a rodar no push só da main.

### Fila da equipe

O módulo novo `equipe` cobre domínio, aplicação, repositório e rotas
`/api/v1/fila/...`.

- **Ordem das transições.** Avançar leva o pedido de `enviado` a `em_preparo`,
  depois a `pronto` e depois a `entregue`. O chamado vai de `aguardando` a
  `em_atendimento` e depois a `concluido`. O gatilho do banco continua valendo.
- **Situação esperada.** Toda ação manda a situação que a pessoa estava vendo.
  O repositório trava a linha com `FOR UPDATE`. Se a situação mudou, a resposta
  é 409 `EQUIPE_ACAO_SITUACAO_DESATUALIZADA` com `detalhes.situacaoAtual`.
  Assim, um clique duplo ou duas pessoas na mesma ação nunca corrompem o
  estado: o teste com oito avanços simultâneos tem um sucesso e sete 409.
- **Cancelamento pela equipe.** Exige motivo, vale até o pedido ser entregue e
  grava o motivo no pedido e na auditoria.
- **Auditoria.** Toda ação grava em `auditoria` (autor `usuario`) e no outbox,
  na mesma transação.
- **Encerrar a mesa.** Grava `fechada_em` e `motivo_fechamento = 'encerrada'`.
  Se houver pedido ou chamado em aberto e a pessoa ainda não confirmou, a
  resposta é 409 `EQUIPE_ENCERRAR_PENDENCIAS_ABERTAS` com as contagens. A sessão
  que só expirou continua `expirada`, e o cliente vê "escaneie".
- **Papéis.** Só dono e gerente usam a fila. Garçom e cozinha entram na V1.1,
  com os perfis do plano; até lá, a equipe do salão usa contas de gerente, e a
  auditoria registra a conta, não a pessoa.

### Eventos novos (contrato definitivo, versão 1)

| Evento                    | Campos                                                       |
| ------------------------- | ------------------------------------------------------------ |
| `PedidoSituacaoAlterada`  | `pedidoId`, `numero`, `mesaId`, `sessaoMesaId`, `de`, `para` |
| `ChamadoSituacaoAlterada` | `chamadoId`, `tipo`, `mesaId`, `sessaoMesaId`, `de`, `para`  |
| `SessaoMesaEncerrada`     | `sessaoMesaId`, `mesaId`                                     |

### Tempo real: pub/sub só avisa, quem recebe reconsulta

O caminho do evento é este:

1. O worker publica o outbox no canal Redis `r:<restaurante>:tempo-real`
   (M05).
2. A API mantém uma única conexão assinante. Cada canal tem uma contagem de
   referências, e cada mensagem é validada pelo contrato e descartada se o
   `restaurante_id` não for o do canal.
3. `GET /api/v1/tempo-real` serve o painel. Exige a sessão do painel e só
   assina o canal do restaurante da sessão.
4. `GET /api/v1/mesa/tempo-real` serve a mesa. Exige o cookie assinado da mesa,
   repassa só os eventos da própria `sessaoMesaId` e não envia dados, só o tipo.
5. Nenhuma rota recebe `restaurante_id` do cliente.

O fluxo começa com o evento `pronto` e manda um batimento a cada 25 s. O
cliente nunca aplica o evento como verdade: a cada evento e a cada `pronto`
(conexão e reconexão), ele reconsulta a fila ou o pedido. Se o Redis cair, o
assinante derruba todos os fluxos. O painel reconecta com backoff (1 s
dobrando até 30 s) e converge pela reconsulta (teste de API "o Redis cai").

### Cliente

O SSE da mesa fica no chunk preguiçoso do pedido e do atendimento. Até o
`pronto` chegar, e sempre que o SSE falhar, um polling de 10 s cobre a lacuna.
`SessaoMesaEncerrada` leva à tela de agradecimento.

### Tela Fila do painel

A tela tem:

- colunas de pedidos (enviado, em preparo, pronto, entregue nas últimas 3 h);
- chamados (aguardando, em atendimento, concluídos nas últimas 3 h);
- mesas abertas, com "Encerrar mesa".

Os alertas são o texto numa região `aria-live` e o destaque do item novo. O
som (WebAudio) é opcional e ligado por botão, porque o navegador exige um
gesto antes de tocar áudio.

### Admin: banco (`0017_admin_e_convites.sql`)

- `suspensoes_restaurante`: histórico de suspensões, com motivo, quem suspendeu,
  quando, e a reativação (motivo, quem, quando). Um índice único parcial deixa
  só uma suspensão aberta por restaurante.
- `convites`: o token é guardado só como hash SHA-256. Vale 72 h e é de uso
  único. Um convite novo invalida os abertos do mesmo dono.
- As duas tabelas seguem o ADR 0006: PK composta, RLS forçado, fábricas e os
  testes 1 a 8.
- As escritas do admin num restaurante passam por `comRestaurante()` com o id
  já resolvido; o admin nunca escreve fora do contexto.

Funções privilegiadas, todas na lista do teste 5, com
`search_path = pg_catalog, pg_temp`:

| Função                           | Para quê                                                                                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `app.admin_valido`               | Confere no banco o admin ativo e com segundo fator. Toda função do admin chama esta.                                                                                                       |
| `app.admin_listar_restaurantes`  | Lista os restaurantes, com a suspensão aberta.                                                                                                                                             |
| `app.admin_resolver_restaurante` | Traduz o slug da URL do admin no id do restaurante.                                                                                                                                        |
| `app.admin_criar_restaurante`    | Cria a conta do dono com hash de senha inutilizável, o restaurante do contexto, o slug e o vínculo, com auditoria. Personalização e convite entram na mesma transação, pelo `app_runtime`. |
| `app.admin_dono_do_restaurante`  | Nome e e-mail do dono, para reenviar o convite.                                                                                                                                            |
| `app.admin_indicadores`          | Contagens agregadas: restaurantes por situação e pedidos nas últimas 24 h.                                                                                                                 |
| `app.aceitar_convite`            | Consome o convite pelo hash, grava a senha, revoga as sessões e audita.                                                                                                                    |

### Ponto único de decisão

`podeReceberPedidos({ situacao, suspenso })` junta a régua de cobrança e a
suspensão aberta. O `CriarPedido` chama só ela. Suspenso segue a regra da
inadimplência: recusa pedidos, mas o cardápio fica no ar e chamar garçom e
pedir a conta continuam funcionando. Na lista do admin, a situação mostrada é
`suspenso` por cima da situação de cobrança; a coluna `restaurantes.situacao`
não muda.

### Convite

O convite vai ao dono pela porta `EnviadorDeEmail` do M04, a mesma da
redefinição de senha. O link leva o token depois de `#`, para não entrar em
logs de servidor nem em `Referer`. A tela `/convite` do painel cria a senha,
com as mesmas regras de senha nova (formato e lista de vazadas).

- **Ambiente local:** o e-mail sai no console da API. Com `CAIXA_DE_EMAIL_LOCAL`,
  cada e-mail também é gravado como JSON nessa pasta. Os testes de API e o e2e
  leem o convite de lá. A variável é recusada fora de `APP_ENV=local`.
- **Fora do ambiente local:** Resend (próxima seção), obrigatório: sem
  `EMAIL_REMETENTE`, a API não sobe.
- **Reserva ao e-mail: copiar link.** Na página do restaurante, o admin pode
  gerar o link do convite para mandar por outro canal. Cada cópia é um convite
  novo, que invalida o anterior (também o do e-mail). O link aparece uma vez, na
  resposta e na tela, e nunca é guardado: no banco fica só o hash. A auditoria
  separa os canais: `convite.gerar` para o e-mail e `convite.copiar_link` para o
  link.

### Provedor de e-mail: Resend

Comparação feita na documentação oficial em 2026-12-01:

|                 | Resend                                                             | Amazon SES                                                                         | Brevo                                                                  |
| --------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Grátis          | 3.000/mês, 100/dia                                                 | sem cota grátis informada na página de preço                                       | 300/dia                                                                |
| Pago            | Pro US$ 20/mês com 50.000; extra US$ 0,90/1.000                    | US$ 0,16/1.000 (até 10 M/mês, plano Essentials)                                    | a partir de 5.000/mês; preço na página depende de JavaScript, não lido |
| Envio no Brasil | região `sa-east-1` disponível, mas os dados da conta ficam nos EUA | região `sa-east-1` (São Paulo), conta e dados na região                            | não informado nas páginas lidas                                        |
| Domínio         | DKIM e SPF por `TXT` e `MX` ou `CNAME`; return-path `send.`        | Easy DKIM por `CNAME` (2048 bits); MAIL FROM próprio com SPF `TXT` e `MX`          | artigo de autenticação recusou o acesso (403)                          |
| Entrada         | sem sandbox                                                        | sandbox por região: só destinatários verificados, 200/dia, 1/s, até pedir produção | conta aprovada antes de enviar                                         |

Escolha: **Resend**, decisão do John. A recomendação técnica inicial era o
Amazon SES em `sa-east-1` (mais barato acima de 3.000/mês e com os dados da
conta em São Paulo). O Resend ganhou por ser mais simples de entrar: sem
sandbox, chave de API única e cota grátis que cobre o piloto. O que aceitamos
com ele:

- os dados da conta (destinatários e conteúdo dos e-mails) ficam nos EUA, o
  que entra no registro de tratamento da LGPD como transferência internacional;
- acima de 3.000 e-mails por mês ou 100 por dia, o plano Pro (US$ 20/mês);
- limite de 10 requisições por segundo, folgado para convites e redefinições.

O adaptador chama `POST https://api.resend.com/emails` com `fetch`, sem SDK,
em texto, com `Authorization: Bearer` e o `User-Agent` exigido. A chave vem da
variável `RESEND_CHAVE_API`, posta pelo cofre de segredos, nunca no
repositório. Uma falha vira `EMAIL_ENVIAR_FALHOU` (503), com o status do
Resend no Sentry. Trocar de provedor é trocar o adaptador da
`EnviadorDeEmail`. Passo a passo de domínio em [email.md](../runbooks/email.md).

Fontes:

- https://resend.com/pricing
- https://resend.com/docs/dashboard/domains/regions
- https://resend.com/docs/add-a-domain.md
- https://resend.com/docs/api-reference/rate-limit.md
- https://resend.com/docs/api-reference/introduction.md
- https://resend.com/docs/api-reference/emails/send-email.md
- https://resend.com/docs/api-reference/errors.md
- https://aws.amazon.com/ses/pricing/
- https://docs.aws.amazon.com/general/latest/gr/ses.html
- https://docs.aws.amazon.com/ses/latest/dg/send-email-authentication-dkim-easy.html
- https://docs.aws.amazon.com/ses/latest/dg/send-email-authentication-spf.html
- https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html
- https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html
- https://www.brevo.com/pricing/
- https://developers.brevo.com/reference/sendtransacemail
- Não acessível (403): https://help.brevo.com/hc/en-us/articles/12163873383186

### Quem entra no admin

As rotas do admin exigem a sessão de admin completa: senha e segundo fator.
A sessão do dono do painel é outro cookie, de outro público, e recebe 401. No
host do painel, as rotas do admin nem existem (404).

### Sessão completa do admin só pelo segundo fator (`0024`)

As funções do admin recebem o resumo da sessão desde a `0022`. A sessão
completa, porém, ainda podia nascer direto de `app.criar_sessao`, que
recebe o ID do titular. Desde a `0024`:

- `criar_sessao` recusa o nível `completa` para o admin; só aceita
  `segundo_fator` e `cadastro`;
- `usar_passo_totp`, `usar_codigo_recuperacao` e
  `concluir_cadastro_segundo_fator` marcam a sessão parcial como confirmada;
  confirmada, ela não serve para mais nada além de ser promovida;
- `app.promover_sessao_admin` é a única origem da sessão completa: revoga a
  parcial confirmada e grava a nova, uma vez só.

**O que isso protege e o que não protege.** Protege contra erro de código
nosso: um caso de uso que abrisse sessão completa sem passar pelo segundo
fator agora é recusado pelo banco. **Não protege contra quem tem a conexão
do app.** O banco não confere o código TOTP: ele só recebe o número do passo,
calculado no app com o segredo que só o app decifra. Com a conexão, basta
chamar `criar_sessao` com o nível `segundo_fator`, depois `usar_passo_totp`
com um passo qualquer maior que o último, e então `promover_sessao_admin`.
O resultado é uma sessão completa. O teste "limite conhecido" em
`funcoes-do-admin.banco.test.ts` mostra esse caminho, para que ninguém leia a
`0024` como defesa contra isso.

### Opção (c), para o módulo de produção

Para quem tem a conexão do app, a defesa real é não ter a conexão que alcança
o admin:

- um papel de banco separado para a API do admin, com `EXECUTE` das funções
  `admin_*`, das do segundo fator e de `promover_sessao_admin` só para ele;
- a API pública (cardápio e painel) não tem esse papel: uma injeção ou falha
  nela não chega ao admin;
- o banco fica sem acesso público e a credencial de cada papel fica no cofre
  de segredos, nunca em variável de ambiente do repositório.

A conferência do TOTP dentro do banco (opção b) foi descartada: custa mais e
não resolve sozinha o problema da credencial.

### Link do Sentry

Vem da variável opcional `URL_SENTRY_DO_ADMIN`. Sem ela, a visão geral não
mostra o link.

## Fora de escopo deste ADR

- modo TV, PWA, push e a meta de 300 painéis (M13);
- detalhe completo, suporte auditado e Bull Board no admin (M15);
- papéis garçom e cozinha (V1.1).

## Consequências

- Cada API mantém uma conexão Redis a mais (assinante). Um fluxo SSE aberto
  segura um socket por aba.
- O proxy da frente precisa de `X-Accel-Buffering: no`, já enviado, e de um
  timeout de leitura acima de 25 s.
- Antes do piloto, o domínio de envio precisa estar verificado no Resend, com
  DKIM, SPF e DMARC, e a chave de envio no cofre de segredos.
