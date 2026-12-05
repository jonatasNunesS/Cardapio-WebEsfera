import { CODIGOS } from '../compartilhado/codigos.ts';
import { contarCaracteres } from '../compartilhado/texto.ts';
import { criarErroDeNegocio, type ErroDeNegocio } from '../compartilhado/erro-de-negocio.ts';
import { Resultado } from '../compartilhado/resultado.ts';
import { criarCorDaMarca, type CorDaMarca } from './cor-da-marca.ts';
import { ehLinkDoInstagram } from './link-instagram.ts';
import { ehLinkDoGoogle } from './link-google.ts';
import { nomeDeRestauranteValido, TAMANHO_MAXIMO_DO_NOME } from '../restaurantes/restaurante.ts';

export const LIMITES_DE_TEXTO = {
  frase: 80,
  boasVindas: 140,
  aoChamarGarcom: 140,
  restauranteFechado: 140,
} as const;

export type CampoDeTexto = keyof typeof LIMITES_DE_TEXTO;

export interface TextosDoCardapio {
  readonly boasVindas: string;
  readonly aoChamarGarcom: string;
  readonly restauranteFechado: string;
}

export interface DadosDaPersonalizacao {
  readonly nome: string;
  readonly corMarca: string;
  readonly logoMidiaId: string | null;
  readonly capaMidiaId: string | null;
  readonly frase: string;
  readonly linkAvaliacaoGoogle: string | null;
  readonly linkInstagram?: string | null | undefined;
  readonly textos: TextosDoCardapio;
}

export interface Personalizacao {
  readonly nome: string;
  readonly cor: CorDaMarca;
  readonly logoMidiaId: string | null;
  readonly capaMidiaId: string | null;
  readonly frase: string;
  readonly linkAvaliacaoGoogle: string | null;
  readonly linkInstagram: string | null;
  readonly textos: TextosDoCardapio;
}

const ID_DA_MIDIA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function imagemInvalida(dados: DadosDaPersonalizacao): 'logoMidiaId' | 'capaMidiaId' | undefined {
  return (['logoMidiaId', 'capaMidiaId'] as const).find((campo) => {
    const valor = dados[campo];
    return valor !== null && !ID_DA_MIDIA.test(valor);
  });
}

function nomeInvalido(): ErroDeNegocio {
  return criarErroDeNegocio(
    CODIGOS.PERSONALIZACAO_PUBLICAR_NOME_INVALIDO,
    `Informe o nome do restaurante, com até ${String(TAMANHO_MAXIMO_DO_NOME)} caracteres e ao menos uma letra ou número.`,
    { campo: 'nome', limite: TAMANHO_MAXIMO_DO_NOME },
  );
}

function textoLongo(campo: CampoDeTexto): ErroDeNegocio {
  return criarErroDeNegocio(
    CODIGOS.PERSONALIZACAO_PUBLICAR_TEXTO_LONGO,
    `O texto passou de ${String(LIMITES_DE_TEXTO[campo])} caracteres.`,
    { campo, limite: LIMITES_DE_TEXTO[campo] },
  );
}

function primeiroTextoLongo(dados: DadosDaPersonalizacao): CampoDeTexto | undefined {
  const valores: Record<CampoDeTexto, string> = { frase: dados.frase, ...dados.textos };
  return (Object.keys(LIMITES_DE_TEXTO) as CampoDeTexto[]).find(
    (campo) => contarCaracteres(valores[campo].trim()) > LIMITES_DE_TEXTO[campo],
  );
}

export function criarPersonalizacao(dados: DadosDaPersonalizacao): Resultado<Personalizacao, ErroDeNegocio> {
  const nome = nomeDeRestauranteValido(dados.nome);
  if (nome === null) {
    return Resultado.falha(nomeInvalido());
  }
  const cor = criarCorDaMarca(dados.corMarca);
  if (!cor.ok) {
    return cor;
  }
  const longo = primeiroTextoLongo(dados);
  if (longo !== undefined) {
    return Resultado.falha(textoLongo(longo));
  }
  const imagem = imagemInvalida(dados);
  if (imagem !== undefined) {
    return Resultado.falha(
      criarErroDeNegocio(
        CODIGOS.PERSONALIZACAO_PUBLICAR_IMAGEM_INVALIDA,
        'Use uma imagem enviada pelo painel.',
        { campo: imagem },
      ),
    );
  }
  const link = dados.linkAvaliacaoGoogle?.trim() ?? '';
  if (link !== '' && !ehLinkDoGoogle(link)) {
    return Resultado.falha(
      criarErroDeNegocio(
        CODIGOS.PERSONALIZACAO_PUBLICAR_LINK_INVALIDO,
        'Esse link não é do Google. Copie o link em "Pedir avaliações" no seu perfil.',
        { campo: 'linkAvaliacaoGoogle' },
      ),
    );
  }
  const instagram = dados.linkInstagram?.trim() ?? '';
  if (instagram !== '' && !ehLinkDoInstagram(instagram)) {
    return Resultado.falha(
      criarErroDeNegocio(
        CODIGOS.PERSONALIZACAO_PUBLICAR_LINK_INVALIDO,
        'Use o endereço do perfil, como https://instagram.com/seurestaurante.',
        { campo: 'linkInstagram' },
      ),
    );
  }
  return Resultado.ok({
    nome,
    cor: cor.valor,
    logoMidiaId: dados.logoMidiaId,
    capaMidiaId: dados.capaMidiaId,
    frase: dados.frase.trim(),
    linkAvaliacaoGoogle: link === '' ? null : link,
    linkInstagram: instagram === '' ? null : instagram,
    textos: {
      boasVindas: dados.textos.boasVindas.trim(),
      aoChamarGarcom: dados.textos.aoChamarGarcom.trim(),
      restauranteFechado: dados.textos.restauranteFechado.trim(),
    },
  });
}
