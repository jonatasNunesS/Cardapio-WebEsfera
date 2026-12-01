# M13: chamado no painel com 300 painéis conectados

Data: 2026-12-01. Meta do plano: chamado no painel em até 2 s (p95) com 300
painéis conectados.

## Máquina

Contêiner de desenvolvimento, com o Postgres, o Redis e o Garage do
`docker compose` local, a API e o worker rodando com Node 24.22.0 na mesma
máquina que o script:

- CPU: Intel Xeon @ 2.10GHz, 4 núcleos;
- memória: 16 GB.

O script, a API, o worker e os bancos dividem os mesmos 4 núcleos. Não é a
máquina de produção: o número prova que o caminho outbox, worker, Redis e
SSE aguenta essa carga, e não substitui o teste de carga do M16.

## Roteiro

`scripts/carga/painel-sse.ts`, com a API em `127.0.0.1:3000` e o worker de pé:

1. cria um dono, um restaurante e 5 mesas, e abre a sessão de cada mesa;
2. abre 300 conexões SSE do painel (`GET /api/v1/tempo-real`), cada uma no
   seu socket, todas do mesmo restaurante (o pior caso do canal Redis);
3. faz 20 chamados de garçom, um a cada 4 s, alternando as mesas, e cancela
   cada um antes do próximo;
4. mede, em cada conexão, o tempo entre o envio do `POST` do chamado e a
   chegada do evento `ChamadoCriado` com aquele `chamadoId`.

```sh
URL_API_CARGA=http://127.0.0.1:3000 PAINEIS=300 CHAMADOS=20 node scripts/carga/painel-sse.ts
```

## Resultado

| Rodada | Conexões aceitas | Entregas esperadas | Perdidas | p50    | p95     | Máximo  |
| ------ | ---------------- | ------------------ | -------- | ------ | ------- | ------- |
| 1      | 300 de 300       | 6.000              | 0        | 733 ms | 1107 ms | 1263 ms |
| 2      | 300 de 300       | 6.000              | 0        | 735 ms | 1019 ms | 1126 ms |

Meta cumprida: p95 abaixo de 2 s nas duas rodadas, sem nenhuma entrega
perdida e sem erro no log da API nem do worker.

## Leitura

A maior parte da latência é o intervalo do publicador da outbox, que roda a
cada 1 s (`publicar-caixa-saida`). Por isso o p50 fica perto de 0,7 s e o
máximo perto de 1,2 s. Se um dia a meta apertar, o primeiro ajuste é esse
intervalo, não o SSE.
