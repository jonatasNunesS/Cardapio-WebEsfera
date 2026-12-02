# Runbook: notificações push do painel

Decisões e motivos no [ADR 0019](../adr/0019-modo-tv-pwa-e-push.md). O painel
avisa o celular da equipe de três coisas: chamado novo, pedido novo e pedido
cancelado pelo cliente.

## Variáveis da API e do worker

| Variável              | Valor                                                                     |
| --------------------- | ------------------------------------------------------------------------- |
| `VAPID_CHAVE_PUBLICA` | A chave pública VAPID (base64url).                                        |
| `VAPID_CHAVE_PRIVADA` | A chave privada. Fica no cofre de segredos, nunca no repositório.         |
| `VAPID_ASSUNTO`       | Um contato para o serviço de push, por exemplo `mailto:avisos@<domínio>`. |

As três vão juntas na API e no worker, ou nenhuma. Sem elas, o painel mostra
"As notificações ainda não estão ligadas neste restaurante" e a fila segue
funcionando.

## Gerar as chaves

Uma vez por ambiente, numa máquina de confiança:

```sh
node --input-type=module -e "import { generateVAPIDKeys } from 'web-push'; console.log(generateVAPIDKeys())"
```

Rode na pasta `pacotes/infraestrutura`, onde o `web-push` está instalado.
Trocar as chaves invalida todas as assinaturas: cada aparelho precisa ligar as
notificações de novo.

## Ligar no aparelho

1. No painel, abra **Fila** e toque em **Ligar notificações neste aparelho**.
2. Aceite a permissão do navegador.
3. No iPhone (iOS 16.4 ou mais novo), o push só funciona com o painel
   instalado: **Compartilhar**, **Adicionar à Tela de Início**, e abra pelo
   ícone.

Com a fila aberta e em foco, o aparelho não mostra a notificação: o som de
alerta da própria fila avisa. Notificações da mesma mesa substituem a anterior.

## Conferir no iPhone (piloto)

O WebKit pede que todo push mostre uma notificação e pode revogar a assinatura
de quem não mostra (https://webkit.org/blog/12945/meet-web-push/). Teste nesta
ordem:

1. Com o painel instalado e aberto na fila, faça um chamado de teste.
2. Feche o painel e faça outro chamado. A notificação precisa chegar.
3. Repita o passo 1 e o 2 algumas vezes. Se o passo 2 parar de notificar, o
   iPhone revogou a assinatura: avise para trocarmos a regra no Safari (ver o
   ADR).

## Quando o envio falha

- Assinatura vencida (resposta 404 ou 410 do serviço de push): é apagada na
  hora, sem nova tentativa.
- Outra falha: o job `entregar-push` tenta 5 vezes com espera crescente, e o
  erro vai ao Sentry com `PUSH_ENVIAR_FALHOU` e o host do serviço de push. A
  notificação vale 10 minutos (`TTL`); depois disso, o serviço descarta.
