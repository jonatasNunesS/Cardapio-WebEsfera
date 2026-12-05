export const DURACAO_DO_SUPORTE_MS = 30 * 60 * 1000;

export function mascararEmail(email: string): string {
  const arroba = email.lastIndexOf('@');
  if (arroba < 1) {
    return '***';
  }
  const local = email.slice(0, arroba);
  const visiveis = local.length > 2 ? 2 : 1;
  return `${local.slice(0, visiveis)}***${email.slice(arroba)}`;
}

export function suporteAtivo(
  acesso: { readonly expiraEm: Date; readonly encerradoEm: Date | null },
  agora: Date,
) {
  return acesso.encerradoEm === null && acesso.expiraEm.getTime() > agora.getTime();
}
