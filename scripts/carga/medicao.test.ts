import { describe, expect, it } from 'vitest';
import { eventosDoBloco, percentil, resumir, uuidv7 } from './medicao.ts';

describe('medição da carga', () => {
  it('percentil pelo método do posto mais próximo', () => {
    const valores = Array.from({ length: 100 }, (_, indice) => indice + 1);
    expect(percentil(valores, 0.95)).toBe(95);
    expect(percentil(valores, 0.5)).toBe(50);
    expect(percentil([7], 0.95)).toBe(7);
  });

  it('resume amostras fora de ordem', () => {
    expect(resumir([30, 10, 20])).toEqual({ amostras: 3, p50: 20, p95: 30, maximo: 30 });
  });

  it('lê eventos SSE e ignora batimentos', () => {
    expect(eventosDoBloco(': batimento\n\nevent: ChamadoCriado\ndata: {"chamadoId":"c1"}')).toEqual([
      { evento: 'ChamadoCriado', dados: '{"chamadoId":"c1"}' },
    ]);
  });

  it('gera UUID v7 com o horário no começo', () => {
    const id = uuidv7(0x0190_0000_0000, Buffer.alloc(10, 0xff));
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(id.startsWith('01900000-0000-7')).toBe(true);
  });
});
