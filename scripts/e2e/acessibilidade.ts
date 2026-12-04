import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, type Page } from '@playwright/test';

const FONTE_DO_AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

interface Violacao {
  readonly id: string;
  readonly nodes: readonly { readonly target: readonly string[] }[];
}

interface JanelaComAxe {
  readonly axe: { run: () => Promise<{ violations: Violacao[] }> };
}

export async function semViolacoesDeAcessibilidade(pagina: Page): Promise<void> {
  await pagina.emulateMedia({ reducedMotion: 'reduce' });
  await pagina.mouse.move(0, 0);
  await pagina.evaluate('Promise.all(document.getAnimations().map((animacao) => animacao.finished))');
  await pagina.evaluate(FONTE_DO_AXE);
  const violacoes = await pagina.evaluate(
    async () => (await (globalThis as unknown as JanelaComAxe).axe.run()).violations,
  );
  expect(
    violacoes.map((violacao) => `${violacao.id}: ${JSON.stringify(violacao.nodes.map((no) => no.target))}`),
  ).toEqual([]);
}

export async function demonstrar(pagina: Page, nome: string, modulo = 'm04'): Promise<void> {
  if (process.env.CAPTURAR_DEMONSTRACOES === '1') {
    await pagina.screenshot({ path: `docs/demonstracoes/${modulo}/${nome}.png`, fullPage: true });
  }
}
