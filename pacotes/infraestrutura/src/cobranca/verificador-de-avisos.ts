import type { DesfechoDaVerificacao, VerificadorDeAvisos } from '@cardapio/aplicacao';
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface CamposDoManifesto {
  readonly dataId: string;
  readonly xRequestId: string;
  readonly ts: string;
}

export interface OpcoesDoVerificador {
  readonly segredos: readonly string[];
  readonly toleranciaMs: number;
  readonly agoraMs?: () => number;
}

const LIMIAR_DE_MILISSEGUNDOS = 1e12;
const FORMATO_DO_V1 = /^[0-9a-f]{64}$/;

function lerCabecalho(cabecalho: string): {
  readonly ts: string | undefined;
  readonly v1: string | undefined;
} {
  const partes = new Map<string, string>();
  for (const parte of cabecalho.split(',')) {
    const igual = parte.indexOf('=');
    if (igual > 0) {
      partes.set(parte.slice(0, igual).trim().toLowerCase(), parte.slice(igual + 1).trim());
    }
  }
  return { ts: partes.get('ts'), v1: partes.get('v1') };
}

// Campo ausente sai do manifesto: https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/notifications/webhooks
export function manifestoDoAviso(campos: CamposDoManifesto): string {
  const id = campos.dataId === '' ? '' : `id:${campos.dataId};`;
  const pedido = campos.xRequestId === '' ? '' : `request-id:${campos.xRequestId};`;
  return `${id}${pedido}ts:${campos.ts};`;
}

export function assinarAviso(segredo: string, campos: CamposDoManifesto): string {
  return createHmac('sha256', segredo).update(manifestoDoAviso(campos)).digest('hex');
}

function iguais(a: string, b: string): boolean {
  const primeiro = Buffer.from(a);
  const segundo = Buffer.from(b);
  return primeiro.length === segundo.length && timingSafeEqual(primeiro, segundo);
}

// A documentação diz milissegundos e o exemplo está em segundos; aceitamos os dois: docs/adr/0014-assinaturas-e-cobranca.md
export function tsEmMs(ts: string): number {
  const valor = Number(ts);
  return valor > LIMIAR_DE_MILISSEGUNDOS ? valor : valor * 1000;
}

export function criarVerificadorDeAvisos(opcoes: OpcoesDoVerificador): VerificadorDeAvisos {
  const agoraMs = opcoes.agoraMs ?? Date.now;
  return {
    verificar({ assinatura, xRequestId, dataId }): DesfechoDaVerificacao {
      const { ts, v1 } = lerCabecalho(assinatura);
      if (ts === undefined || v1 === undefined || !/^\d{1,16}$/.test(ts) || !FORMATO_DO_V1.test(v1)) {
        return 'invalido';
      }
      const confere = opcoes.segredos.some((segredo) =>
        iguais(assinarAviso(segredo, { dataId, xRequestId, ts }), v1),
      );
      if (!confere) {
        return 'invalido';
      }
      return Math.abs(agoraMs() - tsEmMs(ts)) > opcoes.toleranciaMs ? 'fora-do-prazo' : 'valido';
    },
  };
}
