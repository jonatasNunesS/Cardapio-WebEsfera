import { Resultado, type ErroDeNegocio } from '@cardapio/dominio';
import type { AcessoAoRestaurante } from '../../compartilhado/acesso.ts';
import type { DependenciasDaMidia } from '../dependencias.ts';
import { MIDIA_NAO_ENCONTRADA, semPermissaoNaMidia } from '../desfechos.ts';
import { midiaPublicada } from '../publicacao.ts';
import type { MidiaParaOPainel } from './consultar-midias-do-prato.ts';

export async function consultarImagemDaIdentidade(
  dependencias: DependenciasDaMidia,
  acesso: AcessoAoRestaurante,
  midiaId: string,
): Promise<Resultado<MidiaParaOPainel, ErroDeNegocio>> {
  const proibido = semPermissaoNaMidia(acesso);
  if (proibido !== undefined) {
    return Resultado.falha(proibido);
  }
  const midia = await dependencias.midias.obter(acesso.restauranteId, midiaId);
  if (midia === null || midia.finalidade === 'prato' || midia.descartada) {
    return Resultado.falha(MIDIA_NAO_ENCONTRADA);
  }
  return Resultado.ok({
    id: midia.id,
    tipo: midia.tipo,
    situacao: midia.situacao,
    motivoFalha: midia.motivoFalha,
    publicada: midia.derivados === null ? null : midiaPublicada(midia.derivados, dependencias.armazenamento),
  });
}
