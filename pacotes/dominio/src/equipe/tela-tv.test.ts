import { describe, expect, it } from 'vitest';
import {
  expiracaoDaTelaTv,
  expiracaoDoCodigoDeTv,
  normalizarCodigoDeTv,
  normalizarNomeDaTela,
} from './tela-tv.ts';

describe('código de pareamento da TV', () => {
  it('aceita minúsculas, espaços e hífen', () => {
    expect(normalizarCodigoDeTv(' 7k3m-9p2x ')).toBe('7K3M9P2X');
  });

  it('troca O por 0 e I ou L por 1, como no Crockford', () => {
    expect(normalizarCodigoDeTv('O1IL0ABC')).toBe('01110ABC');
  });

  it('recusa tamanho errado e letras fora do alfabeto', () => {
    expect(normalizarCodigoDeTv('ABC')).toBeNull();
    expect(normalizarCodigoDeTv('ABCDEFGU')).toBeNull();
    expect(normalizarCodigoDeTv('ABCD!FGH')).toBeNull();
  });

  it('vale 10 minutos', () => {
    expect(expiracaoDoCodigoDeTv(new Date('2026-12-01T10:00:00Z')).toISOString()).toBe(
      '2026-12-01T10:10:00.000Z',
    );
  });
});

describe('tela de TV', () => {
  it('expira 30 dias depois do último uso', () => {
    expect(expiracaoDaTelaTv(new Date('2026-12-01T10:00:00Z')).toISOString()).toBe(
      '2026-12-31T10:00:00.000Z',
    );
  });

  it('nome sem espaços sobrando, de 1 a 40 caracteres', () => {
    expect(normalizarNomeDaTela('  TV   da cozinha ')).toBe('TV da cozinha');
    expect(normalizarNomeDaTela('   ')).toBeNull();
    expect(normalizarNomeDaTela('x'.repeat(41))).toBeNull();
  });
});
