import { CODIGOS } from '@cardapio/aplicacao';
import { describe, expect, it } from 'vitest';
import { WebPushError } from 'web-push';
import { criarEnviadorWebPush } from './enviador-web-push.ts';

const CHAVES = { assunto: 'mailto:avisos@exemplo.com.br', chavePublica: 'pub', chavePrivada: 'priv' };
const ASSINATURA = { id: 'a1', endpoint: 'https://push.exemplo/x', p256dh: 'p', auth: 'a' };
const MENSAGEM = {
  tipo: 'ChamadoCriado' as const,
  titulo: 'Mesa 4 chamou o garçom',
  corpo: 'Toque para abrir a fila.',
  mesaId: 'm1',
  url: '/fila',
};

function erroDoPush(status: number) {
  const erro = Object.create(WebPushError.prototype) as WebPushError & { statusCode: number };
  Object.assign(erro, { statusCode: status, message: 'falhou' });
  return erro;
}

describe('enviador web-push', () => {
  it('manda a mensagem em JSON com VAPID, TTL de 600 s e urgência alta', async () => {
    const chamadas: unknown[][] = [];
    const enviador = criarEnviadorWebPush(CHAVES, (...args) => {
      chamadas.push(args);
      return Promise.resolve({ statusCode: 201, body: '' });
    });

    expect(await enviador.enviar(ASSINATURA, MENSAGEM)).toBe('entregue');
    expect(chamadas[0]).toEqual([
      { endpoint: ASSINATURA.endpoint, keys: { p256dh: 'p', auth: 'a' } },
      JSON.stringify(MENSAGEM),
      {
        vapidDetails: { subject: CHAVES.assunto, publicKey: 'pub', privateKey: 'priv' },
        TTL: 600,
        urgency: 'high',
        timeout: 10_000,
      },
    ]);
  });

  it.each([404, 410])('status %i quer dizer assinatura expirada', async (status) => {
    const enviador = criarEnviadorWebPush(CHAVES, () => Promise.reject(erroDoPush(status)));

    expect(await enviador.enviar(ASSINATURA, MENSAGEM)).toBe('expirada');
  });

  it('outra falha vira PUSH_ENVIAR_FALHOU, para o job tentar de novo', async () => {
    const enviador = criarEnviadorWebPush(CHAVES, () => Promise.reject(erroDoPush(503)));

    await expect(enviador.enviar(ASSINATURA, MENSAGEM)).rejects.toMatchObject({
      codigo: CODIGOS.PUSH_ENVIAR_FALHOU,
    });
  });

  it('sem chaves, fica indisponível e sem chave pública', () => {
    const enviador = criarEnviadorWebPush(null);

    expect([enviador.disponivel, enviador.chavePublica]).toEqual([false, null]);
  });
});
