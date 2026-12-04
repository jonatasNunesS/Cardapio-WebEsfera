import { expect, test } from '@playwright/test';
import { politicaDeConteudo } from '../../pacotes/config/vite/embutir-css-e-csp.ts';
import { semearRestaurante } from './cliente-apoio.ts';
import { URL_DO_CARDAPIO } from './playwright.config.ts';

const CSP_NO_HTML = /\s*<meta http-equiv="Content-Security-Policy" content="([^"]+)" \/>/;

test('a CSP do build de produção bate com os hashes do CSS e do script embutidos', async ({
  page: pagina,
}) => {
  await pagina.route(/\/assets\/.*\.js$/, (rota) => rota.abort());
  const html = (await (await pagina.goto(`${URL_DO_CARDAPIO}/qualquer/mesa/1`))?.text()) ?? '';
  const servida = CSP_NO_HTML.exec(html)?.[1];

  expect(servida).toBe(politicaDeConteudo(html.replace(CSP_NO_HTML, '')));
  expect(servida).not.toMatch(/unsafe-inline/);
});

test('link malicioso no lugar do número: título genérico e nada injetado', async ({ page: pagina }) => {
  const dialogos: string[] = [];
  pagina.on('dialog', (dialogo) => {
    dialogos.push(dialogo.message());
    void dialogo.dismiss();
  });
  await pagina.route(/\/assets\/.*\.js$/, (rota) => rota.abort());

  await pagina.goto(`${URL_DO_CARDAPIO}/sabor/mesa/%3Cimg%20src=x%20onerror=alert(1)%3E`);

  await expect(pagina.getByRole('heading', { level: 1 })).toHaveText('Abrindo o cardápio');
  expect(await pagina.locator('img').count()).toBe(0);
  expect(dialogos).toEqual([]);
});

test('com o JavaScript bloqueado, a casca já mostra o número da mesa', async ({ page: pagina }) => {
  await pagina.route(/\/assets\/.*\.js$/, (rota) => rota.abort());

  await pagina.goto(`${URL_DO_CARDAPIO}/sabor/mesa/12?c=abc`);

  await expect(pagina.getByRole('heading', { level: 1 })).toHaveText('Abrindo o cardápio da Mesa 12');
});

test('a mesa abre sem nenhuma violação da CSP', async ({ page: pagina }) => {
  const restaurante = await semearRestaurante({
    nome: 'Casca',
    corMarca: '#1F6E43',
    pratos: [{ nome: 'Costela na brasa', precoCentavos: 8900 }],
  });
  const violacoes: string[] = [];
  pagina.on('console', (mensagem) => {
    if (/Content Security Policy/i.test(mensagem.text())) {
      violacoes.push(mensagem.text());
    }
  });

  await pagina.goto(`${URL_DO_CARDAPIO}${restaurante.caminho}`);
  await expect(pagina.getByRole('heading', { level: 1, name: 'Você está na Mesa 12' })).toBeVisible();
  await pagina.getByRole('button', { name: 'Ver cardápio' }).click();
  await expect(pagina.getByRole('link', { name: 'Buscar prato ou ingrediente' })).toBeVisible();

  expect(violacoes).toEqual([]);
});
