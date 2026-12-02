import {
  bloqueadoAte,
  CODIGOS,
  criarErroDeNegocio,
  esquecerAntesDe,
  expiracaoDaTelaTv,
  normalizarCodigoDeTv,
  Resultado,
  type ErroDeNegocio,
} from '@cardapio/dominio';
import type { DependenciasDasTelasTv } from './dependencias.ts';

export interface EntradaDoPareamento {
  readonly codigo: string;
  readonly ip: string;
}

const PUBLICO_DAS_TENTATIVAS = 'painel';

const CODIGO_INVALIDO = criarErroDeNegocio(
  CODIGOS.TV_PAREAR_CODIGO_INVALIDO,
  'Código inválido ou vencido. Gere outro no painel.',
);

export async function parearTv(
  dependencias: DependenciasDasTelasTv,
  entrada: EntradaDoPareamento,
): Promise<Resultado<{ readonly token: string }, ErroDeNegocio>> {
  const agora = dependencias.relogio.agora();
  const alvo = dependencias.segredos.resumo(`pareamento_tv:${entrada.ip}`);
  const [tentativas] = await dependencias.tentativas.consultar(PUBLICO_DAS_TENTATIVAS, [alvo]);
  const bloqueio = tentativas === undefined ? null : bloqueadoAte('pareamento_tv', tentativas, agora);
  if (bloqueio !== null) {
    return Resultado.falha(
      criarErroDeNegocio(CODIGOS.TV_PAREAR_BLOQUEADO, 'Muitas tentativas. Tente de novo em alguns minutos.', {
        tenteDeNovoEm: bloqueio.toISOString(),
      }),
    );
  }
  const codigo = normalizarCodigoDeTv(entrada.codigo);
  const token = dependencias.segredos.token();
  const pareada =
    codigo !== null &&
    (await dependencias.telas.parear(
      dependencias.segredos.resumo(codigo),
      dependencias.segredos.resumo(token),
      agora,
      expiracaoDaTelaTv(agora),
    ));
  if (!pareada) {
    await dependencias.tentativas.registrarFalha(PUBLICO_DAS_TENTATIVAS, alvo, agora, esquecerAntesDe(agora));
    return Resultado.falha(CODIGO_INVALIDO);
  }
  await dependencias.tentativas.limpar(PUBLICO_DAS_TENTATIVAS, alvo);
  return Resultado.ok({ token });
}
