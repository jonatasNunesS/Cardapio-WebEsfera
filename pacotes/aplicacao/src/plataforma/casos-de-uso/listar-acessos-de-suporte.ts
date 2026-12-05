import { CODIGOS, criarErroDeNegocio, Resultado, type ErroDeNegocio } from '@cardapio/dominio';
import { podeGerir, type AcessoAoRestaurante } from '../../compartilhado/acesso.ts';
import type { DependenciasDaGestao } from '../gestao.ts';
import type { AcessoDeSuporte } from '../portas/repositorio-de-suporte.ts';

const SEM_PERMISSAO = criarErroDeNegocio(
  CODIGOS.SUPORTE_CONSULTAR_SEM_PERMISSAO,
  'Só o dono e o gerente veem os acessos de suporte.',
);

export async function listarAcessosDeSuporte(
  dependencias: Pick<DependenciasDaGestao, 'suporte'>,
  acesso: AcessoAoRestaurante,
): Promise<Resultado<readonly AcessoDeSuporte[], ErroDeNegocio>> {
  if (!podeGerir(acesso)) {
    return Resultado.falha(SEM_PERMISSAO);
  }
  return Resultado.ok(await dependencias.suporte.listarDoRestaurante(acesso.restauranteId));
}
