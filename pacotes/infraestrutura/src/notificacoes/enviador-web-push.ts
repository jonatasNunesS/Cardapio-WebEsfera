import {
  CODIGOS,
  ErroDependenciaExterna,
  type AssinaturaPush,
  type EnviadorDePush,
  type MensagemPush,
} from '@cardapio/aplicacao';
import { sendNotification, WebPushError, type RequestOptions } from 'web-push';

export interface ChavesVapid {
  readonly assunto: string;
  readonly chavePublica: string;
  readonly chavePrivada: string;
}

type Enviar = typeof sendNotification;

const TTL_SEGUNDOS = 600;
const TEMPO_MAXIMO_MS = 10_000;
const STATUS_DE_ASSINATURA_EXPIRADA = new Set([404, 410]);

export function opcoesDoEnvio(chaves: ChavesVapid): RequestOptions {
  return {
    vapidDetails: {
      subject: chaves.assunto,
      publicKey: chaves.chavePublica,
      privateKey: chaves.chavePrivada,
    },
    TTL: TTL_SEGUNDOS,
    urgency: 'high',
    timeout: TEMPO_MAXIMO_MS,
  };
}

export function criarEnviadorWebPush(
  chaves: ChavesVapid | null,
  enviar: Enviar = sendNotification,
): EnviadorDePush {
  return {
    disponivel: chaves !== null,
    chavePublica: chaves?.chavePublica ?? null,
    async enviar(assinatura: AssinaturaPush, mensagem: MensagemPush) {
      if (chaves === null) {
        throw new ErroDependenciaExterna(
          CODIGOS.PUSH_ENVIAR_FALHOU,
          'Push sem chaves VAPID',
          { modulo: 'equipe', casoDeUso: 'entregarPush' },
          { provedor: 'web-push', operacao: 'sendNotification' },
        );
      }
      try {
        await enviar(
          { endpoint: assinatura.endpoint, keys: { p256dh: assinatura.p256dh, auth: assinatura.auth } },
          JSON.stringify(mensagem),
          opcoesDoEnvio(chaves),
        );
        return 'entregue';
      } catch (erro) {
        if (erro instanceof WebPushError && STATUS_DE_ASSINATURA_EXPIRADA.has(erro.statusCode)) {
          return 'expirada';
        }
        throw new ErroDependenciaExterna(
          CODIGOS.PUSH_ENVIAR_FALHOU,
          'O serviço de push não aceitou a notificação',
          { modulo: 'equipe', casoDeUso: 'entregarPush' },
          {
            provedor: `web-push:${new URL(assinatura.endpoint).host}`,
            operacao: 'sendNotification',
            ...(erro instanceof WebPushError ? { statusHttp: erro.statusCode } : {}),
          },
          erro,
        );
      }
    },
  };
}
