import { Resultado, type ErroDeNegocio } from '@cardapio/dominio';
import { RESTAURANTE_NAO_ENCONTRADO, SEM_ACESSO_DE_SUPORTE } from '../falhas.ts';
import type { DependenciasDaGestao } from '../gestao.ts';
import type { AcessoDoAdmin } from '../portas/repositorio-da-plataforma.ts';

export async function encerrarSuporte(
  dependencias: Pick<DependenciasDaGestao, 'plataforma' | 'suporte' | 'relogio'>,
  acesso: AcessoDoAdmin,
  slug: string,
): Promise<Resultado<null, ErroDeNegocio>> {
  const restauranteId = await dependencias.plataforma.resolver(acesso, slug);
  if (restauranteId === null) {
    return Resultado.falha(RESTAURANTE_NAO_ENCONTRADO);
  }
  const encerrado = await dependencias.suporte.encerrar(acesso, restauranteId, dependencias.relogio.agora());
  return encerrado ? Resultado.ok(null) : Resultado.falha(SEM_ACESSO_DE_SUPORTE);
}
