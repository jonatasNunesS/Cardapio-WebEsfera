import { normalizarCodigoDeTv } from '@cardapio/dominio';
import { describe, expect, it } from 'vitest';
import { geradorDeCodigoDeTv } from './codigo-de-tv.ts';

describe('gerador do código de TV', () => {
  it('gera códigos que o próprio domínio aceita, sem repetir em mil tentativas', () => {
    const codigos = Array.from({ length: 1000 }, () => geradorDeCodigoDeTv.codigo());

    expect(codigos.every((codigo) => normalizarCodigoDeTv(codigo) === codigo)).toBe(true);
    expect(new Set(codigos).size).toBe(1000);
  });
});
