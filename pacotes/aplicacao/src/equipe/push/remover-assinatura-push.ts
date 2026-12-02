import { Resultado, type ErroDeNegocio } from '@cardapio/dominio';
import type { AcessoAoRestaurante } from '../../compartilhado/acesso.ts';
import { semPermissaoNaFila } from '../desfechos.ts';
import type { DependenciasDoPush } from './dependencias.ts';

export async function removerAssinaturaPush(
  dependencias: Pick<DependenciasDoPush, 'push'>,
  acesso: AcessoAoRestaurante,
  endpoint: string,
): Promise<Resultado<null, ErroDeNegocio>> {
  const proibido = semPermissaoNaFila(acesso);
  if (proibido !== undefined) {
    return Resultado.falha(proibido);
  }
  await dependencias.push.remover(acesso, endpoint);
  return Resultado.ok(null);
}
