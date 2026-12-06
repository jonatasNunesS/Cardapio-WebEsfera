import { Queue, Worker } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarFilasDaPlataforma } from '../filas-da-plataforma.ts';
import type { Redis } from 'ioredis';
import { abrirRedisSimples, esperarAte } from './apoio-filas.ts';

const NOME = `plataforma-${String(Date.now())}`;
const conexoes: Redis[] = [];
const conexao = () => {
  const redis = abrirRedisSimples();
  conexoes.push(redis);
  return redis;
};
let fila: Queue;
let trabalhador: Worker;

beforeAll(async () => {
  fila = new Queue(NOME, { connection: conexao() });
  trabalhador = new Worker(NOME, () => Promise.reject(new Error('falhou para pessoa@exemplo.com')), {
    connection: conexao(),
    autorun: true,
  });
  await trabalhador.waitUntilReady();
});

afterAll(async () => {
  await trabalhador.close();
  await fila.obliterate({ force: true });
  await fila.close();
  for (const redis of conexoes) {
    redis.disconnect();
  }
});

describe('filas da plataforma (BullMQ real)', () => {
  it('lista o job com falha, com o motivo limpo, e o devolve à fila uma vez', async () => {
    const job = await fila.add('processar', { versao: 1 }, { attempts: 1 });
    const id = job.id ?? '';
    await esperarAte(async () => (await fila.getJob(id))?.failedReason !== undefined);
    await trabalhador.pause();
    const filas = criarFilasDaPlataforma({
      filas: [fila],
      limpar: (texto) => texto.replace(/\S+@\S+/g, '[email]'),
    });

    const falhas = await filas.listarFalhas();
    expect(falhas).toContainEqual(
      expect.objectContaining({
        fila: NOME,
        id,
        nome: 'processar',
        tentativas: 1,
        motivo: 'falhou para [email]',
      }),
    );
    expect(await filas.conferir(NOME, id)).toBe('com-falha');
    expect(await filas.reprocessar(NOME, id)).toBe('com-falha');
    expect(await (await fila.getJob(id))?.getState()).toBe('waiting');
    expect(await filas.reprocessar(NOME, id)).toBe('nao-falhou');
  });

  it('job ou fila desconhecidos', async () => {
    const filas = criarFilasDaPlataforma({ filas: [fila], limpar: (texto) => texto });
    expect(await filas.conferir(NOME, 'nao-existe')).toBe('nao-encontrado');
    expect(await filas.conferir('outra-fila', '1')).toBe('nao-encontrado');
  });
});
