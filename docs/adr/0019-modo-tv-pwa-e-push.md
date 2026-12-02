# ADR 0019: Modo TV, PWA do painel e notificações push

- Situação: aceita
- Data: 2026-12-01
- Complementa: [ADR 0018](0018-tempo-real-fila-e-admin.md)

## Contexto

O ADR 0018 deixou para o M13 o modo TV, o PWA do painel, o push e a meta de
carga: chamado no painel em até 2 s (p95) com 300 painéis conectados. A equipe
do salão usa contas de gerente até os papéis da V1.1. Por isso, uma TV
pendurada na parede não pode receber uma sessão que pode tudo.

## Decisões

### Modo TV com pareamento

1. **Código de pareamento.** Na tela "Telas da fila" do painel, uma sessão
   completa do restaurante gera um código:
   - 8 caracteres do alfabeto Crockford base32 (sem `I`, `L`, `O` e `U`),
     cerca de 40 bits;
   - mostrado uma vez, com só o hash SHA-256 no banco;
   - vale 10 minutos e funciona uma vez só.
2. **Limite de tentativas.** O pareamento é a única entrada sem sessão. Cada
   IP (guardado pelo hash) tem 10 falhas livres. Depois disso, vale a mesma
   regra do login: a resposta é 429, com `Retry-After`, e a espera começa em
   1 minuto e dobra a cada nova falha, até 1 hora. As falhas são esquecidas
   24 horas depois da última. Um código certo zera as falhas daquele IP. Com 40 bits e esse limite, adivinhar um código válido dentro dos 10
   minutos é impraticável.
3. **Sessão de TV.** Fica numa tabela própria, `sessoes_tv`, separada de
   `sessoes`. Ela não reaproveita a sessão do painel e não tem usuário.
   - O cookie é `__Host-sessao_tv`.
   - Expira depois de 30 dias sem uso, e cada leitura renova o prazo.
   - Só lê a fila: `GET /api/v1/tv/fila` e `GET /api/v1/tv/tempo-real`. Toda
     outra rota recusa essa sessão, porque cada público tem o seu cookie e a
     sua verificação.
4. **Revogar.** A tela "Telas da fila" lista as TVs pareadas, com nome,
   criação e último uso, e tem o botão "Revogar".
   - A leitura da fila recusa uma sessão revogada na hora.
   - O fluxo SSE aberto confere a sessão a cada batimento (25 s) e fecha se
     ela foi revogada. A TV deixa de receber eventos em até 25 s.
5. **Auditoria.** Gerar o código, parear e revogar ficam na `auditoria`
   (`tv.gerar_codigo`, `tv.parear`, `tv.revogar`).
6. **O que a TV mostra.** Só mesa, itens e situação:
   - pedido: número, mesa, itens (nome, quantidade e observação do item) e
     situação;
   - chamado: mesa, tipo e situação.

   Sem nome de cliente, valores ou totais. O contrato da TV é um esquema Zod
   próprio, estrito, e não um recorte do contrato da fila do painel. Um campo
   novo na fila do painel não vaza para a TV por descuido.

7. **Isolamento.** `sessoes_tv` e `codigos_pareamento_tv` têm
   `restaurante_id` com RLS. A busca da sessão pelo hash do cookie e o
   consumo do código são as únicas leituras antes de saber o restaurante.
   Elas passam por funções `SECURITY DEFINER`, listadas em
   `funcoes-privilegiadas.ts`. Depois disso, tudo passa por `comRestaurante`.

### PWA do painel

- Manifest com `name`, `short_name`, `start_url` `/fila`,
  `display: standalone` e ícones de 192 e 512 px. São os critérios de
  instalação do Chrome (https://web.dev/articles/install-criteria), que não
  exigem um tratador de `fetch` no service worker.
- O service worker (`/sw.js`, escrito à mão, como o do cardápio no ADR 0013)
  só trata `push` e `notificationclick`. Ele não guarda nenhuma resposta em
  cache: o painel é autenticado e não funciona sem rede.

### Push

1. **Biblioteca.** `web-push` 4.0.0, publicada em 2026-11-06. O repositório
   recebe commits com frequência, o último em 2026-11-11, e tem 36 issues
   abertas, nenhuma que bloqueie o uso daqui. A versão 4 é um módulo ES com
   exportações nomeadas e não traz tipos; o `@types/web-push` 3.6.4 descreve a
   API antiga. Por isso, o projeto declara os tipos só das funções que usa,
   conferidos no código-fonte da 4.0.0 (`src/index.js` e
   `src/web-push-error.js`).
2. **Chaves VAPID.** `VAPID_CHAVE_PUBLICA`, `VAPID_CHAVE_PRIVADA` (no cofre
   de segredos) e `VAPID_ASSUNTO` (`mailto:`). As três são opcionais e andam
   juntas. Sem elas, a API responde que o push está indisponível e o worker
   não envia nada. O painel mostra o aviso e a fila segue funcionando.
3. **Assinaturas.** A tabela `assinaturas_push` (com RLS) guarda, por
   restaurante e usuário: o endpoint (único), as chaves `p256dh` e `auth`, a
   criação e o último envio. Ativar o push exige um toque na tela, que é
   quando o navegador pede a permissão, e grava a assinatura. Desativar a
   apaga.
4. **Eventos.** São três, todos da outbox:
   - `ChamadoCriado`: "Mesa 4 chamou o garçom" ou "Mesa 4 pediu a conta";
   - `PedidoCriado`: "Pedido 12 da mesa 4";
   - `PedidoCancelado`: "Mesa 4 cancelou o pedido 12. Não prepare."

   `PedidoCancelado` só é emitido quando o cliente cancela. O cancelamento
   pela equipe é outro evento e não gera push.

5. **Entrega.** O roteamento da outbox põe um job `enviar-push` por evento
   na fila `notificacoes`.
   - Esse job lê o número da mesa e as assinaturas do restaurante, e cria um
     job `entregar-push` por aparelho, com `jobId` igual ao evento mais a
     assinatura. Assim, um aparelho com falha não faz os outros receberem de
     novo.
   - Cada entrega tem 5 tentativas com espera exponencial (seção de filas do
     plano), `TTL` de 600 s e `urgency: high`.
   - A resposta 404 ou 410 do serviço de push apaga a assinatura, sem nova
     tentativa.
6. **Conteúdo.** A mensagem leva só tipo, título, corpo, `mesaId` e o
   caminho `/fila`. Nenhum dado do cliente.
7. **Agrupamento.** Toda notificação usa `tag` `mesa-<mesaId>` e
   `renotify: true`. Dez toques da mesma mesa substituem a notificação
   anterior: o aparelho mostra uma notificação por mesa, com o texto mais
   recente, e não dez.
8. **Fila aberta não notifica.** Quem decide é o service worker, não o
   servidor. Ao receber o push, ele procura com
   `clients.matchAll({ type: 'window', includeUncontrolled: true })` uma
   janela do painel em foco (`focused`), e não só visível. Havendo uma, ele
   não mostra a notificação. O critério é foco porque a exceção à regra de
   sempre mostrar a notificação, na documentação do Chrome, é a de site
   "aberto e em foco"
   (https://web.dev/articles/push-notifications-common-notification-patterns).
   Fora dessa exceção, o Chrome mostra o aviso genérico "This site has been
   updated in the background"
   (https://web.dev/articles/push-notifications-handling-messages).
9. **Risco no Safari e no iPhone.** O WebKit diz que todo push precisa
   mostrar uma notificação, e que violar isso revoga a assinatura
   (https://webkit.org/blog/12945/meet-web-push/). A página não fala da
   exceção do foco. Se o iPhone revogar a assinatura por causa dos pushes
   recebidos com o painel em foco, o aparelho para de receber notificações
   sem nenhum aviso. Esse é o primeiro ponto do teste no iPhone real. Se a
   revogação acontecer, a correção é mostrar sempre a notificação no Safari,
   com a mesma `tag`, sem esconder.

### Meta de carga

O script `scripts/carga/painel-sse.ts` abre 300 conexões SSE do painel contra
o Docker local, cria chamados por mesas de teste e mede o tempo entre a
criação do chamado e a chegada do evento em cada conexão. Ele roda à mão, não
no CI. A demonstração em `docs/demonstracoes/m13` registra o p50, o p95, o
máximo e a máquina usada (CPU e memória). O número prova que a arquitetura
aguenta essa carga, mas não substitui o teste de carga de produção do M16.

## Consequências

- Duas tabelas de sessão (`sessoes` e `sessoes_tv`): a revogação e a limpeza
  das sessões de TV são próprias.
- Uma TV ligada segura uma conexão SSE o tempo todo; o proxy da frente segue
  as regras do runbook do piloto.
- O push depende das chaves VAPID no ambiente e da permissão de cada aparelho.
  O iPhone só recebe com o painel instalado na tela inicial (iOS 16.4 ou mais
  novo).
- O `web-push` 4 sem tipos oficiais exige conferir a declaração local a cada
  atualização da biblioteca.
