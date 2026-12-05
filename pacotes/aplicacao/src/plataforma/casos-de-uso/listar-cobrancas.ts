import type { DependenciasDaGestao } from '../gestao.ts';
import type { CobrancaDaPlataforma } from '../portas/repositorio-da-gestao.ts';
import type { AcessoDoAdmin } from '../portas/repositorio-da-plataforma.ts';

export function listarCobrancas(
  dependencias: Pick<DependenciasDaGestao, 'gestao'>,
  acesso: AcessoDoAdmin,
): Promise<readonly CobrancaDaPlataforma[]> {
  return dependencias.gestao.cobrancas(acesso);
}
