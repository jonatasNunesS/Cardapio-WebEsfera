import {
  gerarCodigoDeTv,
  listarTelasDeTv,
  obterFilaDaTv,
  parearTv,
  revogarTelaDeTv,
  validarSessaoDeTv,
  type AcessoAoRestaurante,
  type DependenciasDasTelasTv,
} from '@cardapio/aplicacao';
import { CODIGOS } from '@cardapio/dominio';
import { createHash, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AcessoAoBanco } from '../banco.ts';
import { criarRepositorioDeTelasTv } from '../equipe/repositorio-de-telas-tv.ts';
import { criarRegistroDeTentativas } from '../identidade/registro-de-tentativas.ts';
import { abrirBanco, consultarComoAdmin, criarRestauranteDeTeste } from './apoio.ts';
import { criarUsuarioDeFabrica } from './fabricas/index.ts';

let banco: AcessoAoBanco;
let dependencias: DependenciasDasTelasTv;
let sequencia = 0;

const geradorDeSegredos = {
  token: () => randomBytes(32).toString('base64url'),
  resumo: (valor: string) => createHash('sha256').update(valor).digest('hex'),
};

beforeAll(() => {
  banco = abrirBanco('api', {}, 10);
  dependencias = {
    telas: criarRepositorioDeTelasTv(banco),
    codigos: {
      codigo: () => {
        sequencia += 1;
        return `${String(Date.now() % 1e7).padStart(7, '0')}${String(sequencia % 10)}`.slice(-8);
      },
    },
    segredos: geradorDeSegredos,
    tentativas: criarRegistroDeTentativas(banco),
    relogio: { agora: () => new Date() },
  };
});

afterAll(async () => {
  await banco.encerrar();
});

async function restauranteComDono(): Promise<AcessoAoRestaurante> {
  const { id } = await criarRestauranteDeTeste(banco);
  const usuarioId = await banco.comRestaurante(id, (transacao) => criarUsuarioDeFabrica(transacao));
  return { restauranteId: id, papel: 'dono', usuarioId };
}

const ip = () => `10.${String(sequencia)}.${String(Math.floor(Math.random() * 250))}.1`;

async function parearNovaTv(acesso: AcessoAoRestaurante): Promise<string> {
  const gerado = await gerarCodigoDeTv(dependencias, acesso, 'TV da cozinha');
  const codigo = gerado.ok ? gerado.valor.codigo : '';
  const pareada = await parearTv(dependencias, { codigo, ip: ip() });
  if (!pareada.ok) {
    throw new Error(`pareamento falhou: ${pareada.erro.codigo}`);
  }
  return pareada.valor.token;
}

describe('telas de TV no Postgres', () => {
  it('pareia com o código, guarda só hashes e audita gerar e parear', async () => {
    const acesso = await restauranteComDono();
    const token = await parearNovaTv(acesso);

    const sessoes = await consultarComoAdmin<{ hash_id: string; nome: string }>(
      'SELECT hash_id, nome FROM sessoes_tv WHERE restaurante_id = $1',
      [acesso.restauranteId],
    );
    expect(sessoes).toEqual([{ hash_id: geradorDeSegredos.resumo(token), nome: 'TV da cozinha' }]);
    const acoes = await consultarComoAdmin<{ acao: string }>(
      'SELECT acao FROM auditoria WHERE restaurante_id = $1 ORDER BY criado_em, acao',
      [acesso.restauranteId],
    );
    expect(acoes.map((linha) => linha.acao)).toEqual(['tv.gerar_codigo', 'tv.parear']);
  });

  it('o código funciona uma vez só', async () => {
    const acesso = await restauranteComDono();
    const gerado = await gerarCodigoDeTv(dependencias, acesso, 'TV');
    const codigo = gerado.ok ? gerado.valor.codigo : '';

    const [primeira, segunda] = await Promise.all([
      parearTv(dependencias, { codigo, ip: ip() }),
      parearTv(dependencias, { codigo, ip: ip() }),
    ]);

    expect([primeira.ok, segunda.ok].sort()).toEqual([false, true]);
  });

  it('código vencido não pareia', async () => {
    const acesso = await restauranteComDono();
    const gerado = await gerarCodigoDeTv(dependencias, acesso, 'TV');
    const codigo = gerado.ok ? gerado.valor.codigo : '';
    await consultarComoAdmin(
      "UPDATE codigos_pareamento_tv SET criado_em = now() - interval '20 minutes', expira_em = now() - interval '10 minutes' WHERE restaurante_id = $1",
      [acesso.restauranteId],
    );

    const pareada = await parearTv(dependencias, { codigo, ip: ip() });

    expect(pareada.ok || pareada.erro.codigo).toBe(CODIGOS.TV_PAREAR_CODIGO_INVALIDO);
  });

  it('a sessão de TV dá o restaurante do código e deixa de valer ao ser revogada', async () => {
    const acesso = await restauranteComDono();
    const token = await parearNovaTv(acesso);
    const listadas = await listarTelasDeTv(dependencias, acesso);
    const [tela] = listadas.ok ? listadas.valor : [];

    expect(await validarSessaoDeTv(dependencias, token)).toEqual({
      ok: true,
      valor: { restauranteId: acesso.restauranteId },
    });
    expect(await revogarTelaDeTv(dependencias, acesso, tela?.id ?? '')).toEqual({ ok: true, valor: null });
    const depois = await validarSessaoDeTv(dependencias, token);
    expect(depois.ok || depois.erro.codigo).toBe(CODIGOS.TV_SESSAO_VALIDAR_INVALIDA);
  });

  it('um restaurante não lista nem revoga a TV de outro', async () => {
    const donoA = await restauranteComDono();
    const donoB = await restauranteComDono();
    await parearNovaTv(donoA);
    const [telaDeA] = await dependencias.telas.listar(donoA, new Date());

    expect(await dependencias.telas.listar(donoB, new Date())).toEqual([]);
    const revogada = await revogarTelaDeTv(dependencias, donoB, telaDeA?.id ?? '');
    expect(revogada.ok || revogada.erro.codigo).toBe(CODIGOS.TV_REVOGAR_NAO_ENCONTRADA);
    expect(await dependencias.telas.listar(donoA, new Date())).toHaveLength(1);
  });

  it('a fila da TV traz mesa, itens e situação, sem valores', async () => {
    const acesso = await restauranteComDono();
    const id = acesso.restauranteId;
    const [mesa, sessao, pedido] = [uuidv7(), uuidv7(), uuidv7()];
    await banco.comRestaurante(id, async (transacao) => {
      await transacao.execute(sql`INSERT INTO mesas (restaurante_id, id, numero, codigo)
        VALUES (${id}, ${mesa}, 4, ${uuidv7().replaceAll('-', '').slice(0, 22)})`);
      await transacao.execute(sql`INSERT INTO sessoes_mesa (restaurante_id, id, mesa_id, aberta_em, expira_em)
        VALUES (${id}, ${sessao}, ${mesa}, now(), now() + interval '4 hours')`);
      await transacao.execute(sql`INSERT INTO pedidos
        (restaurante_id, id, sessao_mesa_id, mesa_id, numero, total_centavos, chave_idempotencia, hash_conteudo)
        VALUES (${id}, ${pedido}, ${sessao}, ${mesa}, 3, 4200, ${uuidv7()}, ${'0'.repeat(64)})`);
    });

    const fila = await obterFilaDaTv(dependencias, id);

    expect(fila.pedidos).toEqual([
      {
        id: pedido,
        numero: 3,
        mesaNumero: 4,
        situacao: 'enviado',
        criadoEm: expect.any(Date) as Date,
        itens: [],
      },
    ]);
    expect(JSON.stringify(fila)).not.toContain('4200');
  });
});
