# Runbook: e-mail (Amazon SES)

Decisões e motivos no [ADR 0018](../adr/0018-tempo-real-fila-e-admin.md). O
Cardápio manda dois e-mails, ambos transacionais: o convite do dono e a
redefinição de senha. Fora do ambiente local, eles saem pelo Amazon SES, na
região de São Paulo (`sa-east-1`).

## Variáveis da API

| Variável                                     | Valor                                                                                              |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `EMAIL_REMETENTE`                            | Obrigatória fora do local, por exemplo `Cardápio WebEsfera <nao-responda@avisos.<domínio>>`        |
| `SES_REGIAO`                                 | `sa-east-1` (padrão)                                                                               |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | No cofre de segredos do ambiente, nunca no repositório. A API lê pela cadeia padrão do SDK da AWS. |

O usuário IAM dessas chaves precisa só de `ses:SendEmail`, limitado à
identidade do domínio de envio.

## Configurar o domínio de envio

Use um subdomínio só para os avisos, por exemplo `avisos.<domínio>`, para
separar a reputação do e-mail das pessoas.

1. **Identidade e DKIM.** No console do SES, em `sa-east-1`, crie a identidade
   do domínio com Easy DKIM (chave de 2048 bits). O SES mostra os registros
   `CNAME` de DKIM; publique-os no DNS exatamente como aparecem.
   Fonte: https://docs.aws.amazon.com/ses/latest/dg/send-email-authentication-dkim-easy.html
2. **SPF e MAIL FROM próprio.** Por padrão, o SES usa um MAIL FROM em
   `amazonses.com`, e o SPF passa sem nada do nosso lado. Para o SPF alinhar com
   o nosso domínio (melhor para o DMARC), configure um MAIL FROM próprio, por
   exemplo `bounce.avisos.<domínio>`. Ele exige um registro SPF (`TXT`) e um
   `MX` nesse subdomínio, com os valores que o console mostra.
   Fonte: https://docs.aws.amazon.com/ses/latest/dg/send-email-authentication-spf.html
3. **DMARC.** Publique `_dmarc.avisos.<domínio>` (`TXT`), começando com
   `p=none` e um endereço de relatórios. Depois de algumas semanas sem falhas
   nos relatórios, suba para `p=quarantine`.

## Sair do sandbox

Uma conta nova do SES começa no sandbox, separado por região. No sandbox:

- só envia para endereços e domínios verificados (ou para o simulador);
- no máximo 200 mensagens a cada 24 horas;
- no máximo 1 mensagem por segundo.

Peça o acesso de produção em `sa-east-1` antes do piloto, descrevendo o uso:
só convites e redefinições de senha, com volume baixo e sem lista de
marketing. Mesmo em produção, o remetente precisa ser uma identidade
verificada.
Fonte: https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html

## Conferir depois de configurar

1. Com a API do ambiente apontando para o SES, peça a redefinição de senha de
   uma conta de teste.
2. O e-mail deve chegar com DKIM e SPF aprovados. No Gmail, "Mostrar original"
   mostra `DKIM: PASS` e `SPF: PASS`.

## Quando o envio falha

- A API responde 503 com `EMAIL_ENVIAR_FALHOU`, e o erro vai ao Sentry com
  `provedor: amazon-ses` e a causa do SES (por exemplo `MessageRejected` no
  sandbox, ou falta de permissão do usuário IAM).
- Um restaurante criado pelo admin continua criado mesmo se o e-mail falhar.
  Use **Reenviar convite** quando o envio voltar, ou **Copiar link do
  convite** para mandar o link por outro canal (ver [piloto.md](piloto.md)).
