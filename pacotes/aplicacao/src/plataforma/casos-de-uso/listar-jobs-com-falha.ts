import type { DependenciasDaGestao } from '../gestao.ts';
import type { JobComFalha } from '../portas/filas-da-plataforma.ts';

export function listarJobsComFalha(
  dependencias: Pick<DependenciasDaGestao, 'filas'>,
): Promise<readonly JobComFalha[]> {
  return dependencias.filas.listarFalhas();
}
