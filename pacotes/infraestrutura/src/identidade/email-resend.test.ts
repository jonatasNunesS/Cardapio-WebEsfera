import { CODIGOS } from '@cardapio/aplicacao';
import { describe, expect, it } from 'vitest';
import { URL_DO_RESEND, criarEnviadorDeEmailResend } from './email-resend.ts';

const OPCOES = { chaveApi: 're_teste', remetente: 'Cardápio WebEsfera <nao-responda@exemplo.com.br>' };
const MENSAGEM = { para: 'dono@brasa.com.br', assunto: 'Convite', texto: 'Crie a sua senha.' };

function buscarQueResponde(resposta: Response, chamadas: [string, RequestInit][] = []): typeof fetch {
  return (url, init) => {
    chamadas.push([url instanceof Request ? url.url : url.toString(), init ?? {}]);
    return Promise.resolve(resposta);
  };
}

describe('e-mail pelo Resend', () => {
  it('manda POST /emails em texto, com a chave no Bearer e o User-Agent', async () => {
    const chamadas: [string, RequestInit][] = [];
    const buscar = buscarQueResponde(new Response('{"id":"e1"}', { status: 200 }), chamadas);
    await criarEnviadorDeEmailResend(OPCOES, buscar).enviar(MENSAGEM);

    const [url, init] = chamadas[0] ?? ['', {}];
    expect(url).toBe(URL_DO_RESEND);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer re_teste',
      'User-Agent': 'cardapio-webesfera/1.0',
    });
    expect(JSON.parse(init.body as string)).toEqual({
      from: OPCOES.remetente,
      to: ['dono@brasa.com.br'],
      subject: 'Convite',
      text: 'Crie a sua senha.',
    });
  });

  it('resposta de erro vira ErroDependenciaExterna EMAIL_ENVIAR_FALHOU, com o status', async () => {
    const buscar = buscarQueResponde(new Response('{"name":"validation_error"}', { status: 422 }));
    await expect(criarEnviadorDeEmailResend(OPCOES, buscar).enviar(MENSAGEM)).rejects.toMatchObject({
      codigo: CODIGOS.EMAIL_ENVIAR_FALHOU,
    });
  });

  it('falha de rede vira EMAIL_ENVIAR_FALHOU, com a causa', async () => {
    const causa = new TypeError('fetch failed');
    const enviador = criarEnviadorDeEmailResend(OPCOES, () => Promise.reject(causa));
    await expect(enviador.enviar(MENSAGEM)).rejects.toMatchObject({
      codigo: CODIGOS.EMAIL_ENVIAR_FALHOU,
      cause: causa,
    });
  });
});
