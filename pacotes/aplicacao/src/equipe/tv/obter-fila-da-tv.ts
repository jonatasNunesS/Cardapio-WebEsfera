import type { FilaDaTv } from '../portas/repositorio-de-telas-tv.ts';
import type { DependenciasDasTelasTv } from './dependencias.ts';

export function obterFilaDaTv(
  dependencias: Pick<DependenciasDasTelasTv, 'telas' | 'relogio'>,
  restauranteId: string,
): Promise<FilaDaTv> {
  return dependencias.telas.fila(restauranteId, dependencias.relogio.agora());
}
