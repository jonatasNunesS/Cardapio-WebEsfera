import { LIMITES_DA_MIDIA } from '@cardapio/dominio';

const DIA_EM_MS = 24 * 60 * 60 * 1000;

export const ATRASO_DA_REMOCAO_MS = LIMITES_DA_MIDIA.diasAteApagarOOriginal * DIA_EM_MS;
