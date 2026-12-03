import { describe, expect, it } from 'vitest';
import { ContasEmMemoria } from '../../testes/dobles.ts';
import { obterEmailDeAcesso } from './obter-email-de-acesso.ts';

describe('ObterEmailDeAcesso', () => {
  it('devolve o e-mail do titular da sessão e nulo para uma sessão desconhecida', async () => {
    const contas = new ContasEmMemoria();
    const id = (await contas.criarUsuario('Dono', 'dono@exemplo.com.br', 'hash')) ?? '';
    contas.titularesDasSessoes.set('resumo-da-sessao', id);

    expect(await obterEmailDeAcesso({ contas }, 'resumo-da-sessao')).toBe('dono@exemplo.com.br');
    expect(await obterEmailDeAcesso({ contas }, id)).toBeNull();
  });
});
