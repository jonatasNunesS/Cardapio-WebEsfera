import { randomInt } from 'node:crypto';
import type { GeradorDeCodigoDeTv } from '@cardapio/aplicacao';
import { ALFABETO_DO_CODIGO_DE_TV, TAMANHO_DO_CODIGO_DE_TV } from '@cardapio/dominio';

export const geradorDeCodigoDeTv: GeradorDeCodigoDeTv = {
  codigo: () =>
    Array.from({ length: TAMANHO_DO_CODIGO_DE_TV }, () =>
      ALFABETO_DO_CODIGO_DE_TV.charAt(randomInt(ALFABETO_DO_CODIGO_DE_TV.length)),
    ).join(''),
};
