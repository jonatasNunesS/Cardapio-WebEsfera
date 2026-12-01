import {
  CODIGOS,
  criarErroDeNegocio,
  expiracaoDaTelaTv,
  Resultado,
  type ErroDeNegocio,
} from '@cardapio/dominio';
import type { DependenciasDasTelasTv } from './dependencias.ts';

export async function validarSessaoDeTv(
  dependencias: Pick<DependenciasDasTelasTv, 'telas' | 'segredos' | 'relogio'>,
  token: string,
): Promise<Resultado<{ readonly restauranteId: string }, ErroDeNegocio>> {
  const agora = dependencias.relogio.agora();
  const restauranteId = await dependencias.telas.usarSessao(
    dependencias.segredos.resumo(token),
    agora,
    expiracaoDaTelaTv(agora),
  );
  return restauranteId === null
    ? Resultado.falha(
        criarErroDeNegocio(CODIGOS.TV_SESSAO_VALIDAR_INVALIDA, 'Esta TV foi desconectada. Pareie de novo.'),
      )
    : Resultado.ok({ restauranteId });
}
