import {
  rotaCom,
  ROTAS_DA_EQUIPE as FILA,
  ROTAS_DAS_TELAS_TV as TV,
  ROTAS_DO_PEDIDO as PEDIDO,
  type CodigoDeTvGeradoApi,
  type RespostaFilaDaTv,
  type RespostaTelasTv,
} from '@cardapio/contratos';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comporApi } from '../index.ts';
import { abrirClienteNaMesa, ambienteDeTeste, enviarComChave, HOSTS } from './mesa-apoio.ts';
import { ipUnico, Navegador } from './navegador.ts';
import { abrirSse } from './sse-apoio.ts';

let servidor: FastifyInstance;

beforeAll(async () => {
  servidor = comporApi(ambienteDeTeste());
  await servidor.listen({ host: '127.0.0.1', port: 0 });
});

afterAll(async () => {
  await servidor.close();
});

async function novaTv(): Promise<Navegador> {
  const tv = new Navegador(servidor, HOSTS.painel, ipUnico());
  await tv.prepararCsrf();
  return tv;
}

async function cenario(nome: string) {
  const mesa = await abrirClienteNaMesa(servidor, nome);
  await enviarComChave(servidor, mesa.cliente, PEDIDO.pedidos, { itens: mesa.itens });
  const gerado = await mesa.dono.navegador.pedir('POST', TV.codigo, { nome: 'TV da cozinha' });
  return { ...mesa, gerado, codigo: gerado.json<CodigoDeTvGeradoApi>().codigo };
}

describe('modo TV pela API', () => {
  it('o dono gera o código, a TV pareia e lê só mesa, itens e situação', async () => {
    const { gerado, codigo } = await cenario('TV feliz');
    expect(gerado.statusCode).toBe(201);
    expect(gerado.headers['cache-control']).toBe('no-store');
    const tv = await novaTv();

    const pareada = await tv.pedir('POST', TV.pareamento, { codigo: codigo.toLowerCase() });
    const fila = await tv.pedir('GET', TV.fila);

    expect(pareada.statusCode).toBe(204);
    expect(tv.cookies.has('__Host-sessao_tv')).toBe(true);
    expect(fila.statusCode).toBe(200);
    const corpo = fila.json<RespostaFilaDaTv>();
    expect(corpo.pedidos).toHaveLength(1);
    expect(Object.keys(corpo.pedidos[0] ?? {}).sort()).toEqual([
      'criadoEm',
      'id',
      'itens',
      'mesaNumero',
      'numero',
      'situacao',
    ]);
    expect(corpo.pedidos[0]?.itens).toEqual([
      { nome: 'Picanha', quantidade: 2, observacao: 'ao ponto' },
      { nome: 'Suco', quantidade: 1, observacao: '' },
    ]);
    expect(fila.body).not.toMatch(/total|centavos|sessaoMesaId/i);
  });

  it('o código funciona uma vez só', async () => {
    const { codigo } = await cenario('TV uma vez');
    await (await novaTv()).pedir('POST', TV.pareamento, { codigo });

    const segunda = await (await novaTv()).pedir('POST', TV.pareamento, { codigo });

    expect(segunda.statusCode).toBe(401);
    expect(segunda.json()).toMatchObject({ codigo: 'TV_PAREAR_CODIGO_INVALIDO' });
  });

  it('a sessão de TV não abre nenhuma rota do painel', async () => {
    const { codigo } = await cenario('TV sem painel');
    const tv = await novaTv();
    await tv.pedir('POST', TV.pareamento, { codigo });

    expect((await tv.pedir('GET', FILA.fila)).statusCode).toBe(401);
    expect((await tv.pedir('GET', TV.telas)).statusCode).toBe(401);
    expect((await tv.pedir('POST', rotaCom(FILA.avancoDoPedido, { id: codigo }), {})).statusCode).toBe(401);
  });

  it('o painel lista a TV e revoga; a TV recebe 401 e perde o cookie', async () => {
    const { dono, codigo } = await cenario('TV revogada');
    const tv = await novaTv();
    await tv.pedir('POST', TV.pareamento, { codigo });
    const { telas } = (await dono.navegador.pedir('GET', TV.telas)).json<RespostaTelasTv>();
    expect(telas.map((tela) => tela.nome)).toEqual(['TV da cozinha']);

    const revogada = await dono.navegador.pedir('POST', rotaCom(TV.revogacao, { id: telas[0]?.id ?? '' }));
    const depois = await tv.pedir('GET', TV.fila);

    expect(revogada.statusCode).toBe(204);
    expect(depois.statusCode).toBe(401);
    expect(tv.cookies.has('__Host-sessao_tv')).toBe(false);
    expect((await dono.navegador.pedir('GET', TV.telas)).json<RespostaTelasTv>().telas).toEqual([]);
  });

  it('um dono não revoga a TV de outro restaurante', async () => {
    const a = await cenario('TV de A');
    const b = await cenario('TV de B');
    await (await novaTv()).pedir('POST', TV.pareamento, { codigo: a.codigo });
    const [telaDeA] = (await a.dono.navegador.pedir('GET', TV.telas)).json<RespostaTelasTv>().telas;

    const revogada = await b.dono.navegador.pedir('POST', rotaCom(TV.revogacao, { id: telaDeA?.id ?? '' }));

    expect(revogada.statusCode).toBe(404);
    expect((await a.dono.navegador.pedir('GET', TV.telas)).json<RespostaTelasTv>().telas).toHaveLength(1);
  });

  it('dez códigos errados do mesmo IP bloqueiam com 429 e Retry-After', async () => {
    const { codigo } = await cenario('TV bloqueada');
    const tv = await novaTv();
    for (let falha = 0; falha < 10; falha += 1) {
      expect((await tv.pedir('POST', TV.pareamento, { codigo: 'ZZZZZZZZ' })).statusCode).toBe(401);
    }

    const bloqueada = await tv.pedir('POST', TV.pareamento, { codigo });

    expect(bloqueada.statusCode).toBe(429);
    expect(Number(bloqueada.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('o pareamento sem CSRF é recusado', async () => {
    const { codigo } = await cenario('TV sem csrf');
    const tv = new Navegador(servidor, HOSTS.painel, ipUnico());

    expect((await tv.pedir('POST', TV.pareamento, { codigo })).statusCode).toBe(403);
  });

  it('o tempo real da TV exige a sessão de TV', async () => {
    const { codigo } = await cenario('TV tempo real');
    const tv = await novaTv();
    await tv.pedir('POST', TV.pareamento, { codigo });

    const semSessao = await abrirSse(servidor, HOSTS.painel, TV.tempoReal);
    const comSessao = await abrirSse(servidor, HOSTS.painel, TV.tempoReal, tv);

    expect([semSessao.status, comSessao.status]).toEqual([401, 200]);
    comSessao.fechar();
  });
});
