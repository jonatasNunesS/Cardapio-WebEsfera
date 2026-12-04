import type { Derivados } from '@cardapio/dominio';
import { midiaPublicada, type EnderecosDeMidia, type ImagemPublicada } from '../midia/publicacao.ts';
import type {
  PersonalizacaoEditavel,
  PersonalizacaoGuardada,
} from './portas/repositorio-de-personalizacao.ts';

export interface PersonalizacaoParaOPainel extends PersonalizacaoEditavel {
  readonly versao: number;
  readonly logo: ImagemPublicada | null;
  readonly capa: ImagemPublicada | null;
}

function imagem(derivados: Derivados | null, enderecos: EnderecosDeMidia): ImagemPublicada | null {
  return derivados === null ? null : midiaPublicada(derivados, enderecos).imagem;
}

export function paraOPainel(
  guardada: PersonalizacaoGuardada,
  enderecos: EnderecosDeMidia,
): PersonalizacaoParaOPainel {
  return {
    ...guardada,
    logo: imagem(guardada.logo, enderecos),
    capa: imagem(guardada.capa, enderecos),
  };
}
