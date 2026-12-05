import {
  diasRestantesDeTeste,
  Resultado,
  situacaoExibida,
  type ErroDeNegocio,
  type SituacaoExibida,
} from '@cardapio/dominio';
import { RESTAURANTE_NAO_ENCONTRADO } from '../falhas.ts';
import type { DependenciasDaGestao } from '../gestao.ts';
import type { DetalheDoRestaurante } from '../portas/repositorio-da-gestao.ts';
import type { AcessoDoAdmin } from '../portas/repositorio-da-plataforma.ts';

export interface DetalheExibido extends DetalheDoRestaurante {
  readonly situacaoExibida: SituacaoExibida;
  readonly diasDeTeste: number | null;
}

export async function verRestaurante(
  dependencias: Pick<DependenciasDaGestao, 'plataforma' | 'gestao' | 'relogio'>,
  acesso: AcessoDoAdmin,
  slug: string,
): Promise<Resultado<DetalheExibido, ErroDeNegocio>> {
  const restauranteId = await dependencias.plataforma.resolver(acesso, slug);
  const agora = dependencias.relogio.agora();
  const detalhe =
    restauranteId === null ? null : await dependencias.gestao.detalhe(acesso, restauranteId, agora);
  if (detalhe === null) {
    return Resultado.falha(RESTAURANTE_NAO_ENCONTRADO);
  }
  return Resultado.ok({
    ...detalhe,
    situacaoExibida: situacaoExibida(detalhe),
    diasDeTeste: detalhe.situacao === 'teste' ? diasRestantesDeTeste(detalhe.testeTerminaEm, agora) : null,
  });
}
