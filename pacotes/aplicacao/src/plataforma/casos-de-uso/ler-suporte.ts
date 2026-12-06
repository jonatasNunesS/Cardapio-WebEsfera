import { mascararEmail, Resultado, type ErroDeNegocio } from '@cardapio/dominio';
import { RESTAURANTE_NAO_ENCONTRADO, SEM_ACESSO_DE_SUPORTE } from '../falhas.ts';
import type { DependenciasDaGestao } from '../gestao.ts';
import type { AcessoDoAdmin } from '../portas/repositorio-da-plataforma.ts';
import type { LeituraDeSuporte } from '../portas/repositorio-de-suporte.ts';

export async function lerSuporte(
  dependencias: Pick<DependenciasDaGestao, 'plataforma' | 'suporte' | 'relogio'>,
  acesso: AcessoDoAdmin,
  slug: string,
): Promise<Resultado<LeituraDeSuporte, ErroDeNegocio>> {
  const restauranteId = await dependencias.plataforma.resolver(acesso, slug);
  if (restauranteId === null) {
    return Resultado.falha(RESTAURANTE_NAO_ENCONTRADO);
  }
  const leitura = await dependencias.suporte.ler(acesso, restauranteId, dependencias.relogio.agora());
  if (leitura === null) {
    return Resultado.falha(SEM_ACESSO_DE_SUPORTE);
  }
  const { dono } = leitura;
  return Resultado.ok({
    ...leitura,
    dono: dono === null ? null : { ...dono, email: mascararEmail(dono.email) },
  });
}
