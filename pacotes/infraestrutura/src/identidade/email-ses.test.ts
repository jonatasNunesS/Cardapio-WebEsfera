import type { SendEmailCommand } from '@aws-sdk/client-sesv2';
import { CODIGOS } from '@cardapio/aplicacao';
import { describe, expect, it } from 'vitest';
import { criarEnviadorDeEmailSes } from './email-ses.ts';

const OPCOES = { regiao: 'sa-east-1', remetente: 'Cardápio WebEsfera <nao-responda@exemplo.com.br>' };
const MENSAGEM = { para: 'dono@brasa.com.br', assunto: 'Convite', texto: 'Crie a sua senha.' };

describe('e-mail pelo Amazon SES', () => {
  it('manda um SendEmail simples, em texto, do remetente configurado para o destinatário', async () => {
    const enviados: SendEmailCommand[] = [];
    await criarEnviadorDeEmailSes(OPCOES, {
      send: (comando) => {
        enviados.push(comando);
        return Promise.resolve({ MessageId: 'm1' });
      },
    }).enviar(MENSAGEM);

    expect(enviados[0]?.input).toEqual({
      FromEmailAddress: OPCOES.remetente,
      Destination: { ToAddresses: ['dono@brasa.com.br'] },
      Content: {
        Simple: {
          Subject: { Data: 'Convite', Charset: 'UTF-8' },
          Body: { Text: { Data: 'Crie a sua senha.', Charset: 'UTF-8' } },
        },
      },
    });
  });

  it('falha do SES vira ErroDependenciaExterna EMAIL_ENVIAR_FALHOU, com a causa', async () => {
    const causa = new Error('MessageRejected');
    const enviador = criarEnviadorDeEmailSes(OPCOES, { send: () => Promise.reject(causa) });

    await expect(enviador.enviar(MENSAGEM)).rejects.toMatchObject({
      codigo: CODIGOS.EMAIL_ENVIAR_FALHOU,
      cause: causa,
    });
  });
});
