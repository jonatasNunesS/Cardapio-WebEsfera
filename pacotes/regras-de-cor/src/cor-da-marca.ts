import { canais, paraHexadecimal, razaoDeContraste } from './contraste.ts';

export const FUNDO_DO_CARDAPIO = '#F7F4F0';
export const TEXTO_PADRAO = '#1F1A17';
export const BRANCO = '#FFFFFF';
export const CONTRASTE_MINIMO_TEXTO = 4.5;
export const CONTRASTE_MINIMO_FUNDO = 3;
const PASSOS_DA_SUGESTAO = 20;

export interface AvaliacaoDaCor {
  readonly cor: string;
  readonly corSobreMarca: string;
  readonly corMarcaTexto: string;
  readonly contrasteTexto: number;
  readonly contrasteFundo: number;
  readonly passa: boolean;
}

export interface AjusteDaCor {
  readonly avaliacao: AvaliacaoDaCor;
  readonly sugestao: string | null;
}

export function avaliarCorDaMarca(hex: string): AvaliacaoDaCor {
  const cor = hex.toUpperCase();
  const corSobreMarca =
    razaoDeContraste(cor, BRANCO) >= razaoDeContraste(cor, TEXTO_PADRAO) ? BRANCO : TEXTO_PADRAO;
  const contrasteTexto = razaoDeContraste(cor, corSobreMarca);
  const contrasteFundo = razaoDeContraste(cor, FUNDO_DO_CARDAPIO);
  return {
    cor,
    corSobreMarca,
    corMarcaTexto: contrasteFundo >= CONTRASTE_MINIMO_TEXTO ? cor : TEXTO_PADRAO,
    contrasteTexto,
    contrasteFundo,
    passa: contrasteTexto >= CONTRASTE_MINIMO_TEXTO && contrasteFundo >= CONTRASTE_MINIMO_FUNDO,
  };
}

export function sugerirCorDaMarca(hex: string): string {
  const [r, g, b] = canais(hex.toUpperCase());
  for (let passo = 1; passo <= PASSOS_DA_SUGESTAO; passo += 1) {
    const fator = 1 - passo / PASSOS_DA_SUGESTAO;
    const candidata = paraHexadecimal([r * fator, g * fator, b * fator]);
    if (avaliarCorDaMarca(candidata).passa) {
      return candidata;
    }
  }
  return TEXTO_PADRAO;
}

export function ajustarCorDaMarca(hex: string): AjusteDaCor {
  const avaliacao = avaliarCorDaMarca(hex);
  return { avaliacao, sugestao: avaliacao.passa ? null : sugerirCorDaMarca(hex) };
}
