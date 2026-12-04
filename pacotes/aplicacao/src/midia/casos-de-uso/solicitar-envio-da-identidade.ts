import {
  LIMITES_DA_MIDIA,
  Resultado,
  validarEnvio,
  type ErroDeNegocio,
  type PedidoDeEnvio,
} from '@cardapio/dominio';
import type { AcessoAoRestaurante } from '../../compartilhado/acesso.ts';
import type { DependenciasDaMidia } from '../dependencias.ts';
import { semPermissaoNaMidia, SO_FOTO_NA_IDENTIDADE } from '../desfechos.ts';
import type { FinalidadeDaIdentidade } from '../portas/repositorio-de-midias.ts';
import type { EnvioAutorizado } from './solicitar-envio-de-midia.ts';

export async function solicitarEnvioDaIdentidade(
  dependencias: DependenciasDaMidia,
  acesso: AcessoAoRestaurante,
  finalidade: FinalidadeDaIdentidade,
  pedido: PedidoDeEnvio,
): Promise<Resultado<EnvioAutorizado, ErroDeNegocio>> {
  const proibido = semPermissaoNaMidia(acesso);
  if (proibido !== undefined) {
    return Resultado.falha(proibido);
  }
  const envio = validarEnvio(pedido);
  if (!envio.ok) {
    return envio;
  }
  if (envio.valor.tipo !== 'foto') {
    return Resultado.falha(SO_FOTO_NA_IDENTIDADE);
  }
  const criada = await dependencias.midias.criarDaIdentidade(acesso.restauranteId, {
    finalidade,
    tipoConteudo: envio.valor.tipoConteudo,
    tamanhoBytes: envio.valor.tamanhoBytes,
  });
  const url = await dependencias.armazenamento.urlDeEnvio({
    caminho: criada.caminhoOriginal,
    tipoConteudo: envio.valor.tipoConteudo,
    tamanhoBytes: envio.valor.tamanhoBytes,
    validadeS: LIMITES_DA_MIDIA.validadeDaUrlDeEnvioS,
  });
  return Resultado.ok({ midiaId: criada.midiaId, ...url });
}
