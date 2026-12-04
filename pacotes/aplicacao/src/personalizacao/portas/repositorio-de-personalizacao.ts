import type { Derivados, TextosDoCardapio } from '@cardapio/dominio';

interface CamposComuns {
  readonly corMarca: string;
  readonly corSobreMarca: string;
  readonly corMarcaTexto: string;
  readonly frase: string;
  readonly linkAvaliacaoGoogle: string | null;
  readonly linkInstagram: string | null;
  readonly textos: TextosDoCardapio;
}

export interface PersonalizacaoPublicada extends CamposComuns {
  readonly logoUrl: string | null;
  readonly capaUrl: string | null;
}

export interface PersonalizacaoNoBanco extends CamposComuns {
  readonly logo: Derivados | null;
  readonly capa: Derivados | null;
}

export interface PersonalizacaoEditavel extends CamposComuns {
  readonly nome: string;
  readonly logoMidiaId: string | null;
  readonly capaMidiaId: string | null;
}

export interface PersonalizacaoGuardada extends PersonalizacaoEditavel {
  readonly versao: number;
  readonly logo: Derivados | null;
  readonly capa: Derivados | null;
}

export type CampoDeImagem = 'logoMidiaId' | 'capaMidiaId';

export type DesfechoDaPublicacao =
  | { readonly tipo: 'publicada'; readonly guardada: PersonalizacaoGuardada }
  | { readonly tipo: 'imagem-invalida'; readonly campo: CampoDeImagem };

export interface RepositorioDePersonalizacao {
  buscar(restauranteId: string): Promise<PersonalizacaoGuardada | null>;
  publicar(
    restauranteId: string,
    autorId: string | null,
    personalizacao: PersonalizacaoEditavel,
  ): Promise<DesfechoDaPublicacao>;
}
