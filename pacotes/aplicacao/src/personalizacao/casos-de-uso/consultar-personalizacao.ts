import { CODIGOS } from '@cardapio/dominio';
import { ErroEstadoInconsistente } from '../../compartilhado/erros/erro-estado-inconsistente.ts';
import type { AcessoAoRestaurante } from '../../compartilhado/acesso.ts';
import type { DependenciasDaPersonalizacao } from '../dependencias.ts';
import { paraOPainel, type PersonalizacaoParaOPainel } from '../personalizacao-para-o-painel.ts';

export async function consultarPersonalizacao(
  dependencias: DependenciasDaPersonalizacao,
  acesso: AcessoAoRestaurante,
): Promise<PersonalizacaoParaOPainel> {
  const guardada = await dependencias.personalizacoes.buscar(acesso.restauranteId);
  if (guardada === null) {
    throw new ErroEstadoInconsistente(
      CODIGOS.PERSONALIZACAO_CONSULTAR_AUSENTE,
      'Restaurante sem personalização: toda criação grava a padrão',
      { modulo: 'personalizacao', casoDeUso: 'ConsultarPersonalizacao', restauranteId: acesso.restauranteId },
    );
  }
  return paraOPainel(guardada, dependencias.enderecos);
}
