import { randomBytes } from 'node:crypto';

export interface Resumo {
  readonly amostras: number;
  readonly p50: number;
  readonly p95: number;
  readonly maximo: number;
}

export function percentil(ordenados: readonly number[], fracao: number): number {
  if (ordenados.length === 0) {
    return Number.NaN;
  }
  const posicao = Math.min(ordenados.length - 1, Math.ceil(fracao * ordenados.length) - 1);
  return ordenados[Math.max(0, posicao)] ?? Number.NaN;
}

export function resumir(latencias: readonly number[]): Resumo {
  const ordenados = [...latencias].sort((a, b) => a - b);
  return {
    amostras: ordenados.length,
    p50: percentil(ordenados, 0.5),
    p95: percentil(ordenados, 0.95),
    maximo: ordenados.at(-1) ?? Number.NaN,
  };
}

export function eventosDoBloco(texto: string): { readonly evento: string; readonly dados: string }[] {
  return texto
    .split('\n\n')
    .map((bloco) => ({
      evento: /^event: (.+)$/m.exec(bloco)?.[1] ?? '',
      dados: /^data: (.+)$/m.exec(bloco)?.[1] ?? '',
    }))
    .filter((item) => item.evento !== '');
}

export function uuidv7(agora = Date.now(), aleatorio = randomBytes(10)): string {
  const hex = agora.toString(16).padStart(12, '0') + aleatorio.toString('hex');
  const variante = ((Number.parseInt(hex.slice(15, 16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-7${hex.slice(12, 15)}-${variante}${hex.slice(16, 19)}-${hex.slice(19, 31)}`;
}
