# Pagamentos pelo Mercado Pago

Como a cobrança funciona e o que fazer quando algo foge do normal. Decisões em
[ADR 0014](../adr/0014-assinaturas-e-cobranca.md).

## Segredos

| Variável                     | Onde        | O que é                                                                                              |
| ---------------------------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| `MP_ACCESS_TOKEN`            | API, worker | Access token da aplicação no Mercado Pago (credencial de teste no sandbox).                          |
| `MP_WEBHOOK_SECRET`          | API         | Assinatura secreta das notificações, gerada no painel do Mercado Pago.                               |
| `MP_WEBHOOK_SECRET_ANTERIOR` | API         | Só durante a troca do segredo: o segredo antigo, aceito junto com o novo.                            |
| `MP_ID_DA_CONTA`             | API, worker | User ID da conta que recebe. A reconsulta exige `collector_id` igual. A conta de teste tem outro ID. |
| `MP_TOLERANCIA_DO_AVISO_MIN` | API         | Tolerância do `ts` do aviso, em minutos (padrão 10).                                                 |
| `URL_MERCADO_PAGO`           | API, worker | Vazio em produção (`https://api.mercadopago.com`). Outro valor só com `APP_ENV=local`.               |

- Um par de credenciais por ambiente: teste em preview e homologação,
  produção só em produção. Nunca no repositório, no `.env.exemplo` com valor
  real, em issue ou em log.
- Trocar o `MP_WEBHOOK_SECRET` (a documentação recomenda renovar de tempos em
  tempos), sem perder aviso:
  1. Copie o segredo atual para `MP_WEBHOOK_SECRET_ANTERIOR` e publique a API.
     Nada muda ainda.
  2. No painel do Mercado Pago, em Webhooks, clique em **Renovar** e copie o
     segredo novo.
  3. Ponha o novo em `MP_WEBHOOK_SECRET` (o antigo continua em
     `MP_WEBHOOK_SECRET_ANTERIOR`) e publique a API. A partir daqui, os dois
     valem.
  4. Entre o passo 2 e o 3, um aviso assinado com o novo recebe 401 e o
     Mercado Pago tenta de novo em 15 min. O que ainda se perder, a
     conciliação diária recupera.
  5. Um dia depois, apague `MP_WEBHOOK_SECRET_ANTERIOR` e publique de novo.
- Trocar o `MP_ACCESS_TOKEN`: atualize API e worker juntos. Durante a troca,
  reconsultas falham e a fila `pagamentos` tenta de novo (8 vezes, com espera
  exponencial).

## Bloqueia o piloto: confirmar no sandbox

A documentação de assinaturas se contradiz sobre como o aviso de assinatura é
configurado (ver ADR 0014, seção Auditoria). Antes do piloto, confirmar no
sandbox, com usuários de teste:

- [ ] o aviso de assinatura (`subscription_preapproval` e
      `subscription_authorized_payment`) chega na URL de "Suas integrações";
- [ ] ele vem com `x-signature` válido para o nosso segredo;
- [ ] o formato do `ts` (segundos ou milissegundos) e se as novas tentativas
      trazem `ts` novo;
- [ ] um `payer_email` diferente da conta de quem paga é recusado, e com qual
      mensagem;
- [ ] o `collector_id` da assinatura é o `MP_ID_DA_CONTA` configurado.
- [ ] `PUT /preapproval/{id}` com `status` `canceled` cancela uma assinatura
      pendente, e o link antigo deixa de aceitar pagamento.

Se o aviso de assinatura não chegar, o piloto ainda funciona: a conciliação
diária ativa a assinatura paga em até 24 h. Mas o dono espera até um dia
depois de pagar, e isso precisa ser dito a ele.

## Reconsulta suspeita

O alerta `PAGAMENTO_PROCESSAR_CONSULTA_SUSPEITA` quer dizer que o Mercado
Pago devolveu uma assinatura ou cobrança que não bate com o que guardamos:
outra conta recebedora, outra moeda, outro valor ou outro restaurante. Nada
foi aplicado. Para ver o motivo:

```sql
SELECT id, topico, recurso_id, suspeita, recebido_em FROM eventos_pagamento
 WHERE suspeita IS NOT NULL ORDER BY recebido_em DESC LIMIT 20;
```

Confira o recurso na API (seção abaixo) antes de qualquer ação manual.

## Duas assinaturas autorizadas

O alerta `PAGAMENTO_CONCILIAR_DUAS_AUTORIZADAS` quer dizer que o Mercado Pago
tem mais de uma assinatura autorizada do mesmo restaurante: o dono está sendo
cobrado duas vezes. Os IDs vêm no alerta. Confira cada um na API (seção
"Conferir uma assinatura na API"), fale com o dono, cancele a que não é a
guardada como atual (`SELECT mp_assinatura_id FROM assinaturas WHERE
restaurante_id = '...' AND situacao <> 'cancelada'`) e estorne o que foi
cobrado nela pelo painel do Mercado Pago.

## Pago após cancelamento

O alerta `PAGAMENTO_PAGO_APOS_CANCELAMENTO` quer dizer que o Mercado Pago
aprovou uma cobrança de uma assinatura que nós já tínhamos cancelado. Nada foi
ativado: a cobrança fica em `pagos_apos_cancelamento` e aparece na tela do
restaurante no admin, seção Cobrança, com o ID da cobrança no Mercado Pago.

1. Confira a cobrança e a assinatura na API (seção "Conferir uma assinatura
   na API").
2. Veja se o restaurante tem outra assinatura viva e paga no mesmo período.
3. Se tem, o dono pagou duas vezes: estorne a cobrança pelo painel do
   Mercado Pago.
4. Se não tem e o dono quer continuar, peça que assine de novo pelo painel e
   estorne esta cobrança; não reative a assinatura cancelada à mão.

A linha continua na tela depois da decisão; registre o que foi feito no
atendimento.

## Sandbox, antes do piloto

O M10 foi feito contra o Mercado Pago falso. Com as credenciais de teste,
num ambiente de homologação:

1. Configure no painel do Mercado Pago a URL de notificação
   `https://<painel>/api/v1/webhooks/mercado-pago` com os tópicos de
   assinaturas (`subscription_preapproval`, `subscription_authorized_payment`)
   e copie a assinatura secreta para `MP_WEBHOOK_SECRET`.
2. No painel do restaurante, em Plano e cobrança, assine o Básico com o
   e-mail de um comprador de teste e siga o link "Pagar no Mercado Pago".
3. Confira: a assinatura foi criada sem plano com `status: pending`; o
   `init_point` abriu o checkout; o aviso chegou e não deu 401 (o log da API
   tem `pagamento.aviso` com `desfecho: aceito`); o restaurante virou `ativo`
   depois da primeira cobrança paga.
4. Confira o formato que a documentação descreve e registre no ADR 0014 o que
   divergir: manifesto do HMAC, `data.id` em minúsculas, se as novas
   tentativas trazem `ts` e `x-request-id` novos, e a busca
   `GET /authorized_payments/search?preapproval_id=<id>`.

Desenvolvimento local, sem rede: `pnpm mp:falso` sobe o Mercado Pago falso em
`127.0.0.1:3999`. Ponha no `.env` `URL_MERCADO_PAGO=http://127.0.0.1:3999` e,
para o falso mandar avisos, `URL_AVISO_FALSO=http://127.0.0.1:3000/api/v1/webhooks/mercado-pago`.
Com a API e o worker no Docker, use `URL_MERCADO_PAGO=http://host.docker.internal:3999` e
suba o falso com `HOST_MERCADO_PAGO_FALSO=0.0.0.0 pnpm mp:falso` (ver
[teste-local.md](teste-local.md)).
Para simular o Mercado Pago:

```sh
curl -X POST http://127.0.0.1:3999/__falso/assinaturas            # lista id e external_reference
curl -X POST http://127.0.0.1:3999/__falso/autorizar/<preapproval_id>
curl -X POST "http://127.0.0.1:3999/__falso/cobrar/<preapproval_id>?pagamento=approved"
curl -X POST "http://127.0.0.1:3999/__falso/fora?valor=1"           # simula indisponibilidade
```

## Um aviso sumiu

Sintoma: o dono pagou, o Mercado Pago mostra a cobrança paga e o painel ainda
mostra teste, carência ou inadimplente.

1. Veja se o aviso chegou: `SELECT id, topico, recurso_id, recebido_em,
tentativas, processado_em, ultimo_erro_codigo FROM eventos_pagamento ORDER
BY recebido_em DESC LIMIT 20;` (como administrador do banco).
2. Chegou e `processado_em` é nulo: veja o job `evento-<id>` na fila
   `pagamentos` do Bull Board. `PAGAMENTO_PROCESSAR_TENTATIVAS_ESGOTADAS` quer
   dizer que as 8 tentativas falharam; o motivo está no Sentry.
3. Não chegou: confira no painel do Mercado Pago o histórico de notificações
   e a URL configurada. Uma sequência de 401 no log da API indica segredo
   trocado; há alerta `PAGAMENTO_AVISO_ASSINATURA_INVALIDA` no Sentry por
   origem.
4. A conciliação diária (`conciliar-cobrancas`) reconsulta toda assinatura
   viva e reenfileira os eventos parados. Para não esperar, rode-a pelo Bull
   Board (fila `rotinas`, agendamento `conciliar-cobrancas`) ou reenfileire o
   job `conciliar-assinatura` do restaurante.

Nunca altere `assinaturas`, `cobrancas` ou `restaurantes.situacao` à mão: só
o worker muda a assinatura, e só depois de reconsultar.

## Conferir uma assinatura na API

Com o token do ambiente (nunca cole o token em chat ou issue):

```sh
curl -s -H "Authorization: Bearer $MP_ACCESS_TOKEN" https://api.mercadopago.com/preapproval/<preapproval_id>
curl -s -H "Authorization: Bearer $MP_ACCESS_TOKEN" "https://api.mercadopago.com/authorized_payments/search?preapproval_id=<preapproval_id>"
```

Compare `status` e `external_reference` (o id do restaurante) com
`assinaturas.situacao` e `assinaturas.restaurante_id`, e o `payment.status`
de cada cobrança com `cobrancas.situacao`.

## Régua da inadimplência

| Dia de atraso (fuso do restaurante) | Situação        | Efeito                                       |
| ----------------------------------- | --------------- | -------------------------------------------- |
| antes do vencimento                 | `teste`/`ativo` | normal                                       |
| 1 a 14                              | `carencia`      | aviso no painel; pedidos seguem              |
| 15 em diante                        | `inadimplente`  | pedidos suspensos; o cardápio continua no ar |

O pagamento confirmado reativa na hora. Os prazos são constantes do domínio
(ADR 0014); mudar exige PR.
