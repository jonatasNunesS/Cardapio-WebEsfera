import type { RepositorioDeContas } from '../portas/repositorio-de-contas.ts';

export function obterEmailDeAcesso(
  dependencias: { readonly contas: RepositorioDeContas },
  hashSessao: string,
): Promise<string | null> {
  return dependencias.contas.emailDaSessao(hashSessao);
}
