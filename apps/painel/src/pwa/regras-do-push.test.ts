import { describe, expect, it } from 'vitest';
import { lerMensagem, opcoesDaNotificacao, precisaNotificar } from './regras-do-push.ts';

const MENSAGEM = {
  titulo: 'Mesa 4 chamou o garçom',
  corpo: 'Toque para abrir a fila.',
  mesaId: 'm1',
  url: '/fila',
};

describe('push no service worker do painel', () => {
  it('lê a mensagem e recusa a malformada', () => {
    expect(lerMensagem(MENSAGEM)).toEqual(MENSAGEM);
    expect(lerMensagem({ titulo: 'x' })).toBeNull();
    expect(lerMensagem(null)).toBeNull();
  });

  it('url de fora do painel cai na fila', () => {
    expect(lerMensagem({ ...MENSAGEM, url: 'https://outro.site' })?.url).toBe('/fila');
  });

  it('não notifica se uma janela do painel está em foco; notifica se só está aberta', () => {
    expect(precisaNotificar([{ focused: false }, { focused: true }])).toBe(false);
    expect(precisaNotificar([{ focused: false }])).toBe(true);
    expect(precisaNotificar([])).toBe(true);
  });

  it('agrupa por mesa com tag e avisa de novo', () => {
    expect(opcoesDaNotificacao(MENSAGEM)).toMatchObject({
      tag: 'mesa-m1',
      renotify: true,
      data: { url: '/fila' },
    });
  });
});
