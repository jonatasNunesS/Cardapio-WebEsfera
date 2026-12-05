import { ajustarCorDaMarca, ehHexadecimal } from '@cardapio/regras-de-cor';
import { criarErroDeNegocio, type ErroDeNegocio } from '../compartilhado/erro-de-negocio.ts';
import { Resultado } from '../compartilhado/resultado.ts';
import { CODIGOS } from '../compartilhado/codigos.ts';

export interface CorDaMarca {
  readonly cor: string;
  readonly corSobreMarca: string;
  readonly corMarcaTexto: string;
}

function arredondar(valor: number): number {
  return Math.floor(valor * 100) / 100;
}

export function criarCorDaMarca(hex: string): Resultado<CorDaMarca, ErroDeNegocio> {
  if (!ehHexadecimal(hex)) {
    return Resultado.falha(
      criarErroDeNegocio(
        CODIGOS.PERSONALIZACAO_PUBLICAR_COR_INVALIDA,
        'A cor precisa estar no formato #RRGGBB.',
        { campo: 'corMarca' },
      ),
    );
  }
  const { avaliacao, sugestao } = ajustarCorDaMarca(hex);
  if (sugestao !== null) {
    return Resultado.falha(
      criarErroDeNegocio(
        CODIGOS.PERSONALIZACAO_PUBLICAR_COR_SEM_CONTRASTE,
        'Essa cor fica ilegível no cardápio. Use a sugestão ou escolha outra.',
        {
          campo: 'corMarca',
          sugestao,
          contrasteTexto: arredondar(avaliacao.contrasteTexto),
          contrasteFundo: arredondar(avaliacao.contrasteFundo),
        },
      ),
    );
  }
  const { cor, corSobreMarca, corMarcaTexto } = avaliacao;
  return Resultado.ok({ cor, corSobreMarca, corMarcaTexto });
}
