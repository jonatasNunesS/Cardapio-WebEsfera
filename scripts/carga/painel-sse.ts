import { randomUUID } from 'node:crypto';
import { request, type IncomingMessage } from 'node:http';
import { cpus, totalmem } from 'node:os';
import { ClienteHttp } from '../semear-local/cliente-http.ts';
import { eventosDoBloco, resumir, uuidv7 } from './medicao.ts';

const API = process.env.URL_API_CARGA ?? 'http://127.0.0.1:3000';
const PAINEIS = Number(process.env.PAINEIS ?? '300');
const CHAMADOS = Number(process.env.CHAMADOS ?? '20');
const MESAS = 5;
const ESPERA_ENTRE_CHAMADOS_MS = 4000;
const PRAZO_DE_CHEGADA_MS = 10_000;
const HOSTS = { painel: 'painel.localhost', cardapio: 'cardapio.localhost' } as const;

const criados = new Map<string, number>();
const latencias: number[] = [];

function abrirPainel(cookie: string): Promise<IncomingMessage> {
  const url = new URL(API);
  return new Promise((resolver, rejeitar) => {
    const pedido = request(
      {
        host: url.hostname,
        port: url.port,
        path: '/api/v1/tempo-real',
        agent: false,
        headers: { host: HOSTS.painel, cookie },
      },
      (resposta) => {
        let resto = '';
        resposta.setEncoding('utf8');
        resposta.on('data', (pedaco: string) => {
          resto += pedaco;
          const corte = resto.lastIndexOf('\n\n');
          if (corte < 0) {
            return;
          }
          for (const { evento, dados } of eventosDoBloco(resto.slice(0, corte))) {
            const inicio =
              evento === 'ChamadoCriado'
                ? criados.get((JSON.parse(dados) as { chamadoId: string }).chamadoId)
                : undefined;
            if (inicio !== undefined) {
              latencias.push(performance.now() - inicio);
            }
          }
          resto = resto.slice(corte + 2);
        });
        resolver(resposta);
      },
    );
    pedido.on('error', rejeitar);
    pedido.end();
  });
}

async function prepararRestaurante() {
  const painel = new ClienteHttp(API, HOSTS.painel);
  await painel.prepararCsrf('/api/v1/csrf');
  const email = `carga-${randomUUID()}@local.cardapio.dev`;
  await painel.exigir('POST', '/api/v1/contas', { nome: 'Carga', email, senha: 'senha-da-carga-local-123' });
  await painel.exigir('POST', '/api/v1/restaurante', { nome: `Carga ${email.slice(6, 14)}` });
  for (let numero = 1; numero <= MESAS; numero += 1) {
    await painel.exigir('POST', '/api/v1/mesas', { numero, nome: null, area: null });
  }
  const { mesas } = await painel.exigir<{ mesas: { link: string }[] }>('GET', '/api/v1/mesas');
  const clientes = await Promise.all(
    mesas.map(async ({ link }) => {
      const cliente = new ClienteHttp(API, HOSTS.cardapio);
      const caminho = new URL(link);
      await cliente.exigir(
        'GET',
        `${caminho.pathname.replace(/^\/([^/]+)\/mesa\//, '/api/v1/cardapios/$1/mesa/')}${caminho.search}`,
      );
      return cliente;
    }),
  );
  return { cookie: painel.cabecalhoDeCookies(), clientes };
}

async function chamar(cliente: ClienteHttp): Promise<void> {
  const inicio = performance.now();
  const chamado = await cliente.exigir<{ id: string }>('POST', '/api/v1/mesa/chamados/garcom', undefined, {
    'idempotency-key': uuidv7(),
  });
  criados.set(chamado.id, inicio);
  await new Promise((fim) => setTimeout(fim, ESPERA_ENTRE_CHAMADOS_MS));
  await cliente.exigir('POST', `/api/v1/mesa/chamados/${chamado.id}/cancelamento`);
}

const { cookie, clientes } = await prepararRestaurante();
const conexoes = await Promise.all(Array.from({ length: PAINEIS }, () => abrirPainel(cookie)));
const recusadas = conexoes.filter((conexao) => conexao.statusCode !== 200).length;
for (let indice = 0; indice < CHAMADOS; indice += 1) {
  const cliente = clientes[indice % clientes.length];
  if (cliente !== undefined) {
    await chamar(cliente);
  }
}
await new Promise((fim) => setTimeout(fim, PRAZO_DE_CHEGADA_MS));
for (const conexao of conexoes) {
  conexao.destroy();
}
const esperadas = (PAINEIS - recusadas) * CHAMADOS;
const resumo = resumir(latencias);
process.stdout.write(
  `${JSON.stringify(
    {
      paineis: PAINEIS,
      recusadas,
      chamados: CHAMADOS,
      esperadas,
      perdidas: esperadas - resumo.amostras,
      latenciaMs: {
        p50: Math.round(resumo.p50),
        p95: Math.round(resumo.p95),
        maximo: Math.round(resumo.maximo),
      },
      maquina: {
        cpu: cpus()[0]?.model ?? 'desconhecida',
        nucleos: cpus().length,
        memoriaGb: Math.round(totalmem() / 1024 ** 3),
      },
    },
    null,
    2,
  )}\n`,
);
