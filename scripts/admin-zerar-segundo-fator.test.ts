import { describe, expect, it } from 'vitest';
import { lerArgumentos } from './admin-zerar-segundo-fator.ts';

describe('admin:zerar-segundo-fator', () => {
  it('lê e-mail normalizado, motivo e responsável', () => {
    expect(
      lerArgumentos([
        '--email',
        ' Ops@WebEsfera.com.br ',
        '--motivo',
        ' Perdeu o celular ',
        '--responsavel',
        'Jonatas',
      ]),
    ).toEqual({ email: 'ops@webesfera.com.br', motivo: 'Perdeu o celular', executadoPor: 'Jonatas' });
  });

  it.each([
    [[]],
    [['--email', 'a@b.co', '--motivo', 'Perdeu']],
    [['--email', 'a@b.co', '--responsavel', 'Jo']],
    [['--email', 'sem-arroba', '--motivo', 'Perdeu', '--responsavel', 'Jo']],
    [['--email', 'a@b.co', '--motivo', 'x', '--responsavel', 'Jo']],
    [['--email', 'a@b.co', '--motivo', 'Perdeu', '--responsavel', 'Jo', '--outro', 'x']],
  ])('recusa %j', (argumentos) => {
    expect(() => lerArgumentos(argumentos)).toThrow();
  });
});
