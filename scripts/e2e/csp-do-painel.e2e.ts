import { expect, test, type Page } from '@playwright/test';
import { POLITICA_DO_PAINEL_E_DO_ADMIN } from '../../pacotes/config/vite/csp-por-cabecalho.ts';
import { donoComMesas } from './mesas-apoio.ts';
import { URL_DO_ADMIN, URL_DO_PAINEL } from './playwright.config.ts';

function vigiarViolacoes(pagina: Page): string[] {
  const violacoes: string[] = [];
  pagina.on('console', (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) {
      violacoes.push(mensagem.text());
    }
  });
  return violacoes;
}

for (const [app, url] of [
  ['painel', `${URL_DO_PAINEL}/entrar`],
  ['painel, rota interna', `${URL_DO_PAINEL}/mesas`],
  ['admin', `${URL_DO_ADMIN}/entrar`],
] as const) {
  test(`${app}: a CSP vem no cabeçalho, com frame-ancestors 'none' e sem unsafe-inline`, async ({
    page: pagina,
  }) => {
    const resposta = await pagina.goto(url);
    const politica = resposta?.headers()['content-security-policy'];

    expect(politica).toBe(POLITICA_DO_PAINEL_E_DO_ADMIN);
    expect(politica).toContain("frame-ancestors 'none'");
    expect(politica).not.toMatch(/unsafe-inline/);
  });
}

test('outro site não consegue enquadrar o painel nem o admin', async ({ page: pagina }) => {
  const violacoes = vigiarViolacoes(pagina);
  await pagina.goto(`${URL_DO_PAINEL}/entrar`);
  await pagina.setContent(
    `<iframe title="painel" src="${URL_DO_PAINEL}/entrar"></iframe><iframe title="admin" src="${URL_DO_ADMIN}/entrar"></iframe>`,
  );

  for (const titulo of ['painel', 'admin']) {
    const quadro = pagina.frameLocator(`iframe[title="${titulo}"]`);
    await expect(quadro.getByRole('button', { name: /Entrar|Continuar/ })).toHaveCount(0);
  }
  await expect.poll(() => violacoes.some((texto) => texto.includes('frame-ancestors'))).toBe(true);
});

test('o painel funciona sob a CSP, sem nenhuma violação', async ({ page: pagina }) => {
  const violacoes = vigiarViolacoes(pagina);
  await donoComMesas(pagina, [1]);
  for (const nome of ['Cardápio', 'Fila', 'Mesas e QR Codes']) {
    await pagina.getByRole('link', { name: nome, exact: true }).first().click();
    await expect(pagina.getByRole('heading', { level: 1 })).toBeVisible();
  }

  expect(violacoes).toEqual([]);
});

test('o admin abre sob a CSP, sem nenhuma violação', async ({ page: pagina }) => {
  const violacoes = vigiarViolacoes(pagina);
  await pagina.goto(`${URL_DO_ADMIN}/entrar`);
  await expect(pagina.getByRole('button', { name: 'Continuar' })).toBeVisible();

  expect(violacoes).toEqual([]);
});
