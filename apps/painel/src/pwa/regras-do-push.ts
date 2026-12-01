export interface MensagemRecebida {
  readonly titulo: string;
  readonly corpo: string;
  readonly mesaId: string;
  readonly url: string;
}

export interface JanelaAberta {
  readonly focused: boolean;
}

export const ICONE_DA_NOTIFICACAO = '/icones/painel-192.png';
const CAMINHO_PADRAO = '/fila';

const ehTexto = (valor: unknown): valor is string => typeof valor === 'string' && valor !== '';

export function lerMensagem(dados: unknown): MensagemRecebida | null {
  if (typeof dados !== 'object' || dados === null) {
    return null;
  }
  const { titulo, corpo, mesaId, url } = dados as Record<string, unknown>;
  if (!ehTexto(titulo) || !ehTexto(corpo) || !ehTexto(mesaId)) {
    return null;
  }
  return { titulo, corpo, mesaId, url: ehTexto(url) && url.startsWith('/') ? url : CAMINHO_PADRAO };
}

// Só o painel em foco dispensa a notificação: docs/adr/0019-modo-tv-pwa-e-push.md
export function precisaNotificar(janelas: readonly JanelaAberta[]): boolean {
  return !janelas.some((janela) => janela.focused);
}

export function opcoesDaNotificacao(mensagem: MensagemRecebida): NotificationOptions & { renotify: boolean } {
  return {
    body: mensagem.corpo,
    tag: `mesa-${mensagem.mesaId}`,
    renotify: true,
    icon: ICONE_DA_NOTIFICACAO,
    data: { url: mensagem.url },
  };
}
