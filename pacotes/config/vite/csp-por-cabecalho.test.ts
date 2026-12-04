import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { POLITICA_DO_PAINEL_E_DO_ADMIN, previaComCsp } from './csp-por-cabecalho.ts';

const RUNBOOK = readFileSync(new URL('../../../docs/runbooks/piloto.md', import.meta.url), 'utf8');

describe('CSP por cabeçalho do painel e do admin', () => {
  it('fecha o enquadramento e não aceita script nem estilo embutido', () => {
    expect(POLITICA_DO_PAINEL_E_DO_ADMIN).toContain("frame-ancestors 'none'");
    expect(POLITICA_DO_PAINEL_E_DO_ADMIN).toContain("script-src 'self'");
    expect(POLITICA_DO_PAINEL_E_DO_ADMIN).toContain("style-src 'self'");
    expect(POLITICA_DO_PAINEL_E_DO_ADMIN).not.toMatch(/unsafe-inline|unsafe-eval|\*/);
  });

  it('a prévia local serve a mesma política', () => {
    expect(previaComCsp(5173).headers['Content-Security-Policy']).toBe(POLITICA_DO_PAINEL_E_DO_ADMIN);
  });

  it('o runbook de produção traz exatamente a mesma política', () => {
    expect(RUNBOOK).toContain(
      `add_header Content-Security-Policy "${POLITICA_DO_PAINEL_E_DO_ADMIN}" always;`,
    );
  });
});
