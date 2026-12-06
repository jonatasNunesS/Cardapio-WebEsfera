import { describe, expect, it } from 'vitest';
import { DURACAO_DO_SUPORTE_MS, mascararEmail, suporteAtivo } from './suporte.ts';

describe('suporte da plataforma', () => {
  it('mascara o e-mail mantendo só o começo e o domínio', () => {
    expect(mascararEmail('joao.silva@gmail.com')).toBe('jo***@gmail.com');
    expect(mascararEmail('ab@x.com')).toBe('a***@x.com');
    expect(mascararEmail('a@x.com')).toBe('a***@x.com');
    expect(mascararEmail('sem-arroba')).toBe('***');
  });

  it('o acesso vale 30 minutos e acaba ao ser encerrado', () => {
    const inicio = new Date('2026-12-05T12:00:00Z');
    const expiraEm = new Date(inicio.getTime() + DURACAO_DO_SUPORTE_MS);
    expect(DURACAO_DO_SUPORTE_MS).toBe(1_800_000);
    expect(suporteAtivo({ expiraEm, encerradoEm: null }, inicio)).toBe(true);
    expect(suporteAtivo({ expiraEm, encerradoEm: null }, expiraEm)).toBe(false);
    expect(suporteAtivo({ expiraEm, encerradoEm: inicio }, inicio)).toBe(false);
  });
});
