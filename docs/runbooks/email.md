# Runbook: e-mail (Resend)

Decisões e motivos no [ADR 0018](../adr/0018-tempo-real-fila-e-admin.md). O
Cardápio manda dois e-mails, ambos transacionais: o convite do dono e a
redefinição de senha. Fora do ambiente local, eles saem pelo Resend.

## Variáveis da API

| Variável           | Valor                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `EMAIL_REMETENTE`  | Obrigatória fora do local, por exemplo `Cardápio WebEsfera <nao-responda@avisos.<domínio>>` |
| `RESEND_CHAVE_API` | Obrigatória fora do local. Vem do cofre de segredos do ambiente, nunca do repositório.      |

Crie a chave com permissão **Sending access**, limitada ao domínio de envio,
e não com acesso total.

## Configurar o domínio de envio

Use um subdomínio só para os avisos, por exemplo `avisos.<domínio>`, para
separar a reputação do e-mail das pessoas.

1. **Domínio e região.** No painel do Resend, em **Domains**, adicione o
   subdomínio e escolha a região `sa-east-1` (São Paulo), a mais próxima dos
   destinatários.
2. **DKIM e SPF.** O Resend mostra os registros (`TXT` de DKIM, e `MX` e `TXT`
   de SPF no return-path, por padrão `send.avisos.<domínio>`). Publique-os no
   DNS exatamente como aparecem. Num `CNAME`, desligue o proxy do provedor de
   DNS (a nuvem laranja da Cloudflare, por exemplo).
   Fonte: https://resend.com/docs/add-a-domain.md
3. **DMARC.** Depois de verificado, publique `_dmarc.avisos.<domínio>`
   (`TXT`), começando com `p=none` e um endereço de relatórios. Depois de
   algumas semanas sem falhas nos relatórios, suba para `p=quarantine`.
   Fonte: https://resend.com/docs/dashboard/domains/dmarc.md

O `from` precisa ser do domínio verificado; senão, o Resend responde 403.

## Conferir depois de configurar

1. Com a API do ambiente apontando para o Resend, peça a redefinição de senha
   de uma conta de teste.
2. O e-mail deve chegar com DKIM e SPF aprovados. No Gmail, "Mostrar original"
   mostra `DKIM: PASS` e `SPF: PASS`. O painel do Resend, em **Logs**, mostra a
   requisição.

## Quando o envio falha

- A API responde 503 com `EMAIL_ENVIAR_FALHOU`, e o erro vai ao Sentry com
  `provedor: resend`, o status e o corpo da resposta (por exemplo 403 de
  domínio não verificado, ou 429 acima do limite de 10 por segundo).
- Um restaurante criado pelo admin continua criado mesmo se o e-mail falhar.
  Use **Reenviar convite** quando o envio voltar, ou **Copiar link do
  convite** para mandar o link por outro canal (ver [piloto.md](piloto.md)).
- Acima da cota grátis (3.000 por mês ou 100 por dia), o Resend recusa o
  envio: assine o plano Pro.
