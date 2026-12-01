import { ROTAS_DO_PUSH, type RespostaChavePublicaDoPush } from '@cardapio/contratos';
import { api } from '../api.ts';

export type SituacaoDoPush = 'sem-suporte' | 'indisponivel' | 'bloqueado' | 'ativo' | 'inativo';

export function chaveEmBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(base64url.length / 4) * 4, '=');
  return Uint8Array.from(atob(base64), (letra) => letra.charCodeAt(0));
}

export function suportaPush(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function registro(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register('/sw.js', { type: 'module', scope: '/' });
  return navigator.serviceWorker.ready;
}

async function chavePublica(): Promise<string | null> {
  const resposta = await api.pedir<RespostaChavePublicaDoPush>('GET', ROTAS_DO_PUSH.chavePublica);
  return resposta.ok ? resposta.dados.chavePublica : null;
}

export async function situacaoDoPush(): Promise<SituacaoDoPush> {
  if (!suportaPush()) {
    return 'sem-suporte';
  }
  if (Notification.permission === 'denied') {
    return 'bloqueado';
  }
  if ((await chavePublica()) === null) {
    return 'indisponivel';
  }
  const atual = await (await registro()).pushManager.getSubscription();
  return atual === null ? 'inativo' : 'ativo';
}

export async function ativarPush(): Promise<SituacaoDoPush> {
  const chave = await chavePublica();
  if (chave === null) {
    return 'indisponivel';
  }
  if ((await Notification.requestPermission()) !== 'granted') {
    return 'bloqueado';
  }
  const assinatura = await (
    await registro()
  ).pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: chaveEmBytes(chave),
  });
  const resposta = await api.pedir('POST', ROTAS_DO_PUSH.assinaturas, assinatura.toJSON());
  return resposta.ok ? 'ativo' : 'inativo';
}

export async function desativarPush(): Promise<SituacaoDoPush> {
  const assinatura = await (await registro()).pushManager.getSubscription();
  if (assinatura !== null) {
    await api.pedir('POST', ROTAS_DO_PUSH.remocao, { endpoint: assinatura.endpoint });
    await assinatura.unsubscribe();
  }
  return 'inativo';
}
