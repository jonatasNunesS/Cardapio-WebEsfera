import { describe, expect, it } from 'vitest';
import { ContasEmMemoria } from '../../testes/dobles.ts';
import { obterEmailDeAcesso } from './obter-email-de-acesso.ts';

describe('ObterEmailDeAcesso', () => {
  it('devolve o e-mail do próprio usuário e nulo para um id desconhecido', async () => {
    const contas = new ContasEmMemoria();
    const id = (await contas.criarUsuario('Dono', 'dono@exemplo.com.br', 'hash')) ?? '';

    expect(await obterEmailDeAcesso({ contas }, id)).toBe('dono@exemplo.com.br');
    expect(await obterEmailDeAcesso({ contas }, 'outro')).toBeNull();
  });
});
