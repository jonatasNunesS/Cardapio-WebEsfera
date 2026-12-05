export {
  avaliarCorDaMarca,
  BRANCO,
  CONTRASTE_MINIMO_FUNDO,
  CONTRASTE_MINIMO_TEXTO,
  FUNDO_DO_CARDAPIO,
  razaoDeContraste,
  sugerirCorDaMarca,
  TEXTO_PADRAO,
} from '@cardapio/regras-de-cor';
export type { AvaliacaoDaCor } from '@cardapio/regras-de-cor';
export { criarCorDaMarca } from './cor-da-marca.ts';
export type { CorDaMarca } from './cor-da-marca.ts';
export { ehLinkDoGoogle } from './link-google.ts';
export { ehLinkDoInstagram, TAMANHO_MAXIMO_DO_LINK_DO_INSTAGRAM } from './link-instagram.ts';
export { criarPersonalizacao, LIMITES_DE_TEXTO } from './personalizacao.ts';
export type {
  CampoDeTexto,
  DadosDaPersonalizacao,
  Personalizacao,
  TextosDoCardapio,
} from './personalizacao.ts';
