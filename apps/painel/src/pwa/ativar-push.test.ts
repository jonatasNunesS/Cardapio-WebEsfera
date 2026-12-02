import { describe, expect, it } from 'vitest';
import { chaveEmBytes } from './ativar-push.ts';

describe('chave VAPID para o navegador', () => {
  it('converte base64url sem preenchimento em bytes', () => {
    expect([...chaveEmBytes('AQID-_8')]).toEqual([1, 2, 3, 251, 255]);
  });
});
