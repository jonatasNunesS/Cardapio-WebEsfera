import {
  CODIGOS,
  criarErroDeNegocio,
  expiracaoDoCodigoDeTv,
  normalizarNomeDaTela,
  Resultado,
  type ErroDeNegocio,
} from '@cardapio/dominio';
import type { AcessoAoRestaurante } from '../../compartilhado/acesso.ts';
import { semPermissaoNaFila } from '../desfechos.ts';
import type { DependenciasDasTelasTv } from './dependencias.ts';

export interface CodigoDeTvGerado {
  readonly codigo: string;
  readonly expiraEm: Date;
}

export async function gerarCodigoDeTv(
  dependencias: DependenciasDasTelasTv,
  acesso: AcessoAoRestaurante,
  nomeDigitado: string,
): Promise<Resultado<CodigoDeTvGerado, ErroDeNegocio>> {
  const proibido = semPermissaoNaFila(acesso);
  if (proibido !== undefined || acesso.usuarioId === undefined) {
    return Resultado.falha(proibido ?? semUsuario());
  }
  const nome = normalizarNomeDaTela(nomeDigitado);
  if (nome === null) {
    return Resultado.falha(
      criarErroDeNegocio(CODIGOS.TV_PAREAR_NOME_INVALIDO, 'Dê um nome de 1 a 40 caracteres para a TV.'),
    );
  }
  const agora = dependencias.relogio.agora();
  const codigo = dependencias.codigos.codigo();
  const expiraEm = expiracaoDoCodigoDeTv(agora);
  await dependencias.telas.criarCodigo(acesso, {
    hashCodigo: dependencias.segredos.resumo(codigo),
    nome,
    criadoPor: acesso.usuarioId,
    criadoEm: agora,
    expiraEm,
  });
  return Resultado.ok({ codigo, expiraEm });
}

function semUsuario(): ErroDeNegocio {
  return criarErroDeNegocio(CODIGOS.EQUIPE_ACAO_SEM_PERMISSAO, 'Só o dono ou o gerente pareia uma TV.');
}
