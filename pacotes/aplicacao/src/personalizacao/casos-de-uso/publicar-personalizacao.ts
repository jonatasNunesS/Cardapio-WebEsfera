import {
  CODIGOS,
  criarErroDeNegocio,
  criarPersonalizacao,
  Resultado,
  type DadosDaPersonalizacao,
  type ErroDeNegocio,
} from '@cardapio/dominio';
import { podeGerir, type AcessoAoRestaurante } from '../../compartilhado/acesso.ts';
import type { DependenciasDaPersonalizacao } from '../dependencias.ts';
import { paraOPainel, type PersonalizacaoParaOPainel } from '../personalizacao-para-o-painel.ts';

const SEM_PERMISSAO = criarErroDeNegocio(
  CODIGOS.PERSONALIZACAO_PUBLICAR_SEM_PERMISSAO,
  'Só o dono ou o gerente publica a personalização.',
);

function imagemIndisponivel(campo: string): ErroDeNegocio {
  return criarErroDeNegocio(
    CODIGOS.PERSONALIZACAO_PUBLICAR_IMAGEM_INVALIDA,
    'A imagem ainda não está pronta ou não foi enviada para este campo. Envie de novo.',
    { campo },
  );
}

export async function publicarPersonalizacao(
  dependencias: DependenciasDaPersonalizacao,
  acesso: AcessoAoRestaurante,
  dados: DadosDaPersonalizacao,
): Promise<Resultado<PersonalizacaoParaOPainel, ErroDeNegocio>> {
  if (!podeGerir(acesso)) {
    return Resultado.falha(SEM_PERMISSAO);
  }
  const personalizacao = criarPersonalizacao(dados);
  if (!personalizacao.ok) {
    return personalizacao;
  }
  const { cor, ...resto } = personalizacao.valor;
  const desfecho = await dependencias.personalizacoes.publicar(
    acesso.restauranteId,
    acesso.usuarioId ?? null,
    {
      ...resto,
      corMarca: cor.cor,
      corSobreMarca: cor.corSobreMarca,
      corMarcaTexto: cor.corMarcaTexto,
    },
  );
  if (desfecho.tipo === 'imagem-invalida') {
    return Resultado.falha(imagemIndisponivel(desfecho.campo));
  }
  return Resultado.ok(paraOPainel(desfecho.guardada, dependencias.enderecos));
}
