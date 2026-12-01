/// <reference lib="webworker" />
import { lerMensagem, opcoesDaNotificacao, precisaNotificar } from './regras-do-push.ts';

declare const self: ServiceWorkerGlobalScope;

async function aoReceber(dados: unknown): Promise<void> {
  const mensagem = lerMensagem(dados);
  if (mensagem === null) {
    return;
  }
  const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (precisaNotificar(janelas)) {
    await self.registration.showNotification(mensagem.titulo, opcoesDaNotificacao(mensagem));
  }
}

async function abrirPainel(url: string): Promise<void> {
  const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const aberta = janelas.find((janela) => new URL(janela.url).origin === self.location.origin);
  if (aberta === undefined) {
    await self.clients.openWindow(url);
    return;
  }
  await aberta.focus();
  await aberta.navigate(url);
}

self.addEventListener('push', (evento) => {
  const dados: unknown = evento.data?.json();
  evento.waitUntil(aoReceber(dados));
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const url = lerMensagem({
    titulo: '-',
    corpo: '-',
    mesaId: '-',
    ...(evento.notification.data as object),
  })?.url;
  evento.waitUntil(abrirPainel(url ?? '/fila'));
});
