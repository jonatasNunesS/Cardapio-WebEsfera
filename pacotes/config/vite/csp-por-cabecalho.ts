// Painel e admin levam a CSP por cabeçalho, porque frame-ancestors não vale em meta: docs/adr/0003-dominios-e-ambientes.md
export const POLITICA_DO_PAINEL_E_DO_ADMIN = [
  "script-src 'self'",
  "style-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const CABECALHOS_DO_PAINEL_E_DO_ADMIN = {
  'Content-Security-Policy': POLITICA_DO_PAINEL_E_DO_ADMIN,
} as const;

export function previaComCsp(porta: number) {
  return { host: '127.0.0.1', port: porta, strictPort: true, headers: CABECALHOS_DO_PAINEL_E_DO_ADMIN };
}
