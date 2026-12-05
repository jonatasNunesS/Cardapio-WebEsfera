import { ajustarCorDaMarca, ehHexadecimal, type AjusteDaCor } from '@cardapio/regras-de-cor';
import type { TemaRestaurante } from '@cardapio/ui';

export interface CorDaPrevia {
  readonly tema: TemaRestaurante;
  readonly ajuste: AjusteDaCor | null;
}

function temaDe(ajuste: AjusteDaCor): TemaRestaurante {
  const final = ajuste.sugestao === null ? ajuste.avaliacao : ajustarCorDaMarca(ajuste.sugestao).avaliacao;
  return { corMarca: final.cor, corSobreMarca: final.corSobreMarca, corMarcaTexto: final.corMarcaTexto };
}

export function corDaPrevia(digitada: string, publicada: TemaRestaurante): CorDaPrevia {
  if (!ehHexadecimal(digitada)) {
    return { tema: publicada, ajuste: null };
  }
  const ajuste = ajustarCorDaMarca(digitada);
  return { tema: temaDe(ajuste), ajuste };
}

export function contrasteParaExibir(valor: number): string {
  return String(Math.floor(valor * 100) / 100).replace('.', ',');
}
