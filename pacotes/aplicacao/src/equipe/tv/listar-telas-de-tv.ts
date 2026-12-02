import { Resultado, type ErroDeNegocio } from '@cardapio/dominio';
import type { AcessoAoRestaurante } from '../../compartilhado/acesso.ts';
import { semPermissaoNaFila } from '../desfechos.ts';
import type { TelaTv } from '../portas/repositorio-de-telas-tv.ts';
import type { DependenciasDasTelasTv } from './dependencias.ts';

export async function listarTelasDeTv(
  dependencias: Pick<DependenciasDasTelasTv, 'telas' | 'relogio'>,
  acesso: AcessoAoRestaurante,
): Promise<Resultado<readonly TelaTv[], ErroDeNegocio>> {
  const proibido = semPermissaoNaFila(acesso);
  if (proibido !== undefined) {
    return Resultado.falha(proibido);
  }
  return Resultado.ok(await dependencias.telas.listar(acesso, dependencias.relogio.agora()));
}
