import { CODIGOS, criarErroDeNegocio, Resultado, type ErroDeNegocio } from '@cardapio/dominio';
import type { AcessoAoRestaurante } from '../../compartilhado/acesso.ts';
import { semPermissaoNaFila } from '../desfechos.ts';
import type { DependenciasDasTelasTv } from './dependencias.ts';

export async function revogarTelaDeTv(
  dependencias: Pick<DependenciasDasTelasTv, 'telas' | 'relogio'>,
  acesso: AcessoAoRestaurante,
  telaId: string,
): Promise<Resultado<null, ErroDeNegocio>> {
  const proibido = semPermissaoNaFila(acesso);
  if (proibido !== undefined) {
    return Resultado.falha(proibido);
  }
  const revogada = await dependencias.telas.revogar(acesso, telaId, dependencias.relogio.agora());
  return revogada
    ? Resultado.ok(null)
    : Resultado.falha(
        criarErroDeNegocio(CODIGOS.TV_REVOGAR_NAO_ENCONTRADA, 'Esta TV não existe ou já foi desconectada.'),
      );
}
