import { describe, expect, it } from 'vitest';
import { contrasteParaExibir, corDaPrevia } from './cor-da-previa.ts';

const PUBLICADA = { corMarca: '#B4441F', corSobreMarca: '#FFFFFF', corMarcaTexto: '#B4441F' };

describe('corDaPrevia', () => {
  it('usa a cor digitada quando ela é legível', () => {
    const previa = corDaPrevia('#2f6b3a', PUBLICADA);
    expect(previa.tema).toEqual({ corMarca: '#2F6B3A', corSobreMarca: '#FFFFFF', corMarcaTexto: '#2F6B3A' });
    expect(previa.ajuste?.sugestao).toBeNull();
  });

  it('mostra o tom sugerido quando a cor digitada não passa', () => {
    const previa = corDaPrevia('#E0B000', PUBLICADA);
    expect(previa.ajuste?.sugestao).toBe('#A88400');
    expect(previa.tema.corMarca).toBe('#A88400');
  });

  it.each(['', '#E0B', 'vermelho'])(
    'mantém a publicada enquanto o hexadecimal está incompleto: "%s"',
    (cor) => {
      expect(corDaPrevia(cor, PUBLICADA)).toEqual({ tema: PUBLICADA, ajuste: null });
    },
  );

  it('exibe o contraste sem arredondar para cima, como o servidor', () => {
    expect(contrasteParaExibir(1.8499)).toBe('1,84');
  });
});
