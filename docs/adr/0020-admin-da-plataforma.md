# ADR 0020: Admin da plataforma

- Situação: aceita
- Data: 2026-12-05
- Complementa: [ADR 0008](0008-identidade-e-sessoes.md), [ADR 0018](0018-tempo-real-fila-e-admin.md)

## Contexto

O M15 dá ao admin da WebEsfera o que falta para operar a plataforma: detalhe
do restaurante, troca de slug, cobranças de todos os restaurantes, acesso de
suporte, jobs com falha e recuperação do segundo fator. Hoje existe um único
admin.

## Decisões

### Papéis ficam para depois

1. A coluna `administradores.papel` continua no modelo.
2. Todo admin com sessão completa tem acesso total. Nenhuma regra lê o papel.
3. Quando houver mais de um admin, um ADR novo define os papéis e a tela de
   recuperação do segundo fator.

### Auditoria

1. Toda escrita do admin vai para `auditoria`, com motivo quando a ação pede:
   suspender, reativar, convite, troca de slug, suporte e reprocessar job.
2. Toda leitura de dado de dentro do restaurante pelo suporte também é
   auditada: `suporte.consultar` e `suporte.revelar_email_do_dono`.
3. Listagens da plataforma (restaurantes, visão geral, cobranças, falhas) não
   são auditadas: mostram só dados da plataforma, sem dado pessoal do cliente.
4. Ações sem restaurante (reprocessar job) gravam com `restaurante_id` nulo
   por `app.admin_auditar_plataforma`, que aceita só ações de uma lista fixa.

### Acesso de suporte

1. Só leitura, pelo admin, com motivo obrigatório, por 30 minutos. Abrir de
   novo enquanto vale devolve o mesmo acesso.
2. O dono recebe um e-mail com o motivo e vê o registro em "Suporte" no
   painel. Não há push.
3. O e-mail do dono aparece mascarado. Ver o e-mail completo é uma ação
   separada, auditada.
4. Os dados vêm de `comRestaurante()`, sob RLS, depois que
   `plataforma.resolver` confirma a sessão do admin.

### Troca de slug

1. Exige o slug novo repetido (confirmação) e motivo.
2. O slug antigo vai para `historico_slugs`; `resolver_mesa` já responde
   `redirecionar`, e a API devolve 301. QR Codes impressos continuam abrindo a
   mesa certa.
3. A troca sobe `versao_cardapio`, porque o cache do cardápio inclui o slug.
4. Voltar a um slug antigo do próprio restaurante é permitido; usar um slug
   que é ou foi de outro restaurante, não.

### Filas

1. O Bull Board fica em modo só leitura para todos (`readOnlyMode`,
   `allowRetries: false`). Qualquer método além de GET e HEAD recebe 403.
2. Reprocessar um job com falha é uma ação própria do admin, com motivo e
   auditoria antes do `Job.retry('failed')`. Job inexistente ou que não está
   em falha é recusado sem auditoria.

### Recuperação do segundo fator

1. Sem tela: o script `pnpm admin:zerar-segundo-fator` roda com acesso direto
   ao banco e a credencial das migrações. Passo a passo no
   [runbook do admin](../runbooks/admin.md).
2. `app.zerar_segundo_fator_admin` só pode ser executada por `cardapio_dono`.
   Ela zera o TOTP, apaga os códigos de recuperação, troca a senha por uma
   temporária, revoga as sessões e audita com autor `sistema`.

### Papel nas migrações

A 0024 termina com `RESET ROLE` de sessão. Antes da correção, as migrações
aplicadas depois dela na mesma execução rodavam como `cardapio_migracao`, e a
0026 precisou de `SET LOCAL ROLE cardapio_dono` no próprio arquivo.

Desde a correção, o migrador faz `SET LOCAL ROLE cardapio_dono` logo depois do
`BEGIN` de cada migração, e de novo antes de registrá-la. Nas migrações sem
transação, faz `SET ROLE cardapio_dono` antes de cada passo. Nenhum arquivo
precisa definir o papel, e um `RESET ROLE` dentro de uma migração não afeta a
seguinte. O teste de catálogo confere o dono de todo objeto dos esquemas
`public`, `app` e `migracoes`: relações, funções, tipos e os esquemas.

As funções auxiliares `app.admin_completo` e `app.admin_da_sessao` são de
`funcoes_privilegiadas` por decisão da 0022: sem EXECUTE para PUBLIC, só as
funções SECURITY DEFINER as chamam.

## Consequências

- Um admin só, com acesso total: a segurança depende da senha, do segundo
  fator e da auditoria. Revisar quando entrar o segundo admin.
- O suporte não escreve nada no restaurante. Correções continuam com o dono
  ou por migração.
