# ADR 0002: Fronteiras entre camadas

- Situação: aceita (M00)
- Data: 2026-10-21

## Contexto

O plano (seção 2) define Clean Architecture: interface, aplicação e domínio,
com a infraestrutura implementando as portas. Com uma IA escrevendo o código,
a regra precisa ser verificada pela máquina, não pela memória de quem revisa.

## Decisão

O `eslint-plugin-boundaries` 7 (regra `boundaries/dependencies`, com
`default: disallow` e `checkAllOrigins: true`) classifica cada arquivo pela
pasta e só permite o que está listado. Bibliotecas externas e módulos do Node
também passam pelas políticas. A configuração está em
`pacotes/config/eslint.config.ts`.

| Elemento          | Pasta                                                   | Pode importar                                                                                                  |
| ----------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `regras-de-cor`   | `pacotes/regras-de-cor`                                 | Nada: nem pacote do monorepo, nem biblioteca, nem `node:*` (desde o M14)                                       |
| `dominio`         | `pacotes/dominio`                                       | Só `regras-de-cor` (desde o M14); nenhuma biblioteca nem `node:*`                                              |
| `aplicacao`       | `pacotes/aplicacao`                                     | `dominio`                                                                                                      |
| `infraestrutura`  | `pacotes/infraestrutura`                                | `banco`, `aplicacao`, `dominio`, `config`, `contratos` (desde o M05) e bibliotecas, menos `pg` e `drizzle-orm` |
| `banco`           | `pacotes/infraestrutura/src/banco`                      | `aplicacao`, `dominio`, `config` e bibliotecas, inclusive `pg` e `drizzle-orm` (desde o M02)                   |
| `contratos`       | `pacotes/contratos`                                     | Só a biblioteca `zod`                                                                                          |
| `observabilidade` | `pacotes/observabilidade`                               | `dominio`, `aplicacao` (desde o M01), `config` e bibliotecas                                                   |
| `ui`              | `pacotes/ui`                                            | Nada do monorepo; bibliotecas                                                                                  |
| `config`          | `pacotes/config`                                        | Nada do monorepo; bibliotecas                                                                                  |
| `app-servidor`    | `apps/api`, `apps/worker`                               | `aplicacao`, `contratos`, `observabilidade`, `config`, a própria `composicao` e bibliotecas                    |
| `composicao`      | `apps/api/src/composicao`, `apps/worker/src/composicao` | Tudo o que o `app-servidor` pode, mais `infraestrutura` e o próprio app                                        |
| `app-web`         | `apps/cardapio`, `apps/painel`, `apps/admin`            | `contratos`, `ui`, `config`, `regras-de-cor` (desde o M14), `@cardapio/observabilidade/web` e bibliotecas      |
| `ferramentas`     | `scripts`                                               | `config`, `infraestrutura` (desde o M02, para `pnpm banco:migrar`) e bibliotecas                               |

Arquivos de teste (`*.test.ts`, `*.test.tsx`) também podem importar `vitest`
e `node:*`, inclusive no domínio. Os testes do elemento `banco` também podem
importar a observabilidade, para provar que a violação de RLS chega ao Sentry
como `fatal` (ADR 0006).

Desde o M04:

- Os testes de `dominio`, `aplicacao` e `ui` podem importar `contratos`. É
  onde ficam os vetores de contraste compartilhados
  (`contratos/src/cor-da-marca/casos.ts`): o teste dos tokens do `ui` e o da
  `CorDaMarca` do domínio leem os mesmos casos, e uma mudança na fórmula de um
  lado quebra o outro. O código de produção desses pacotes continua sem
  importar `contratos`.
- Desde o M14, o cálculo de contraste e o ajuste da cor da marca ficam em
  `pacotes/regras-de-cor`, um pacote de funções puras que não importa nada. O
  domínio usa o pacote para validar a publicação, e o painel usa o mesmo pacote
  na prévia ao vivo, sem chamar a API. É a única exceção à regra de que o
  domínio não importa outro pacote: assim a regra fica num lugar só, sem cópia
  no painel. Um teste do domínio confere que a prévia e a publicação dão o
  mesmo resultado para um conjunto de cores, incluindo as que precisam de
  ajuste.
- `@cardapio/aplicacao/testes` exporta as portas em memória usadas nos testes
  dos casos de uso. Os testes da API também as usam; não é importação nova,
  porque o `app-servidor` já pode importar `aplicacao`.
- `@cardapio/contratos/cliente` é o cliente HTTP dos apps (CSRF e Problem
  Details). Fica num subcaminho porque usa `fetch`, e os pacotes que importam
  os esquemas de `contratos` (domínio, aplicação) não têm os tipos do
  navegador. Continua sem importar nada além de globais.
- `ui` ganhou o gancho `useEnvioDeFormulario`, que não conhece a API: recebe
  uma função que devolve `{ ok, dados }` ou `{ ok: false, problema }` e só
  depende da forma do Problem Details.

As 9 regras do M00:

1. `dominio` não importa nenhum pacote do monorepo nem biblioteca externa,
   salvo utilitários puros aprovados neste ADR (nenhum até agora).
2. `aplicacao` só importa `dominio`.
3. `infraestrutura` importa `aplicacao`, `dominio`, `config` e, desde o M05,
   `contratos`: o adaptador de filas valida o payload de cada job e a mensagem
   de tempo real com os esquemas Zod de `contratos` (ADR 0009).
4. `contratos` só importa a biblioteca Zod.
5. `observabilidade` importa `dominio`, `aplicacao` e `config`. A `aplicacao`
   entrou no M01: a observabilidade implementa a porta `RelatorDeErros` (ADR 0005).
6. `ui` não importa nada do monorepo.
7. `apps/api` e `apps/worker` importam `aplicacao`, `contratos`,
   `observabilidade` e `config`. Só os arquivos em `src/composicao/` importam
   `infraestrutura`.
8. `apps/cardapio`, `apps/painel` e `apps/admin` importam `contratos`, `ui` e
   `config`, e do pacote de observabilidade só `@cardapio/observabilidade/web`
   (desde o M01, ADR 0005). Nunca `infraestrutura`, `aplicacao` ou `dominio`.
9. Dependência circular entre arquivos quebra o CI (madge).
10. Desde o M02: fora de `pacotes/infraestrutura/src/banco`, ninguém importa
    `pg` ou `drizzle-orm`, nem a composição. Assim todo acesso ao banco passa
    por `comRestaurante()`, `comSistema()` ou `semRestaurante()` (ADR 0006).

### Por que a exceção da composição

A inversão de dependência exige que alguém ligue cada porta (definida na
aplicação) ao seu adaptador (na infraestrutura). Esse ponto é a raiz de
composição de cada processo. Concentrá-la em `src/composicao/` deixa o resto
da API e do worker (rotas, processadores de fila) sem saber qual adaptador está
por trás. Trocar Mercado Pago, provedor de mídia ou e-mail muda só a
composição. Os apps React não têm composição de infraestrutura: falam com a
API por HTTP, com os esquemas de `contratos`.

### Onde ficam os erros (código no M01)

- `dominio/src/compartilhado`: `Resultado`, `ErroDeNegocio`, `ErroAplicacao` e
  `ErroInvarianteDominio`, em TypeScript puro. Assim o domínio lança e devolve
  os próprios erros sem importar nada.
- `aplicacao`: `ErroDependenciaExterna` e `ErroIsolamentoInquilino`, junto das
  portas que os produzem.
- `observabilidade`: só traduz esses erros para o Sentry e o logger.

### O pacote ui no M00

`pacotes/ui` exporta só `montarAplicacao`, a montagem do React com
`StrictMode`, que os três apps usavam igual. Os tokens e os componentes chegam
no M03.

## Consequências

- Um import proibido quebra `pnpm lint` e o CI, com a mensagem apontando para
  este ADR.
- `pacotes/config/eslint/fronteiras.test.ts` prova a regra: `dominio`
  importando `infraestrutura` falha; a composição da API importando
  `infraestrutura` passa; uma rota da API importando `infraestrutura` falha;
  `pg` e `drizzle-orm` só passam dentro de `pacotes/infraestrutura/src/banco`.
- Liberar uma biblioteca no domínio exige mudar este ADR.
