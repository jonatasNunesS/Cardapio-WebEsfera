import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { demonstrar, semViolacoesDeAcessibilidade } from './acessibilidade.ts';
import { semearRestaurante } from './cliente-apoio.ts';
import { URL_DO_CARDAPIO, URL_DO_PAINEL } from './playwright.config.ts';

test.use({ serviceWorkers: 'block' });

async function entrarNoPainel(contexto: BrowserContext, cookies: ReadonlyMap<string, string>) {
  await contexto.addCookies(
    [...cookies].map(([name, value]) => ({
      name,
      value,
      domain: new URL(URL_DO_PAINEL).hostname,
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'Lax' as const,
    })),
  );
  return contexto.newPage();
}

async function pedirMoqueca(cliente: Page, caminho: string) {
  await cliente.goto(`${URL_DO_CARDAPIO}${caminho}`);
  await cliente.getByRole('button', { name: 'Ver cardápio' }).click();
  await cliente.getByRole('link', { name: 'Moqueca da casa' }).first().click();
  await cliente.getByRole('button', { name: 'Adicionar ao pedido' }).click();
  await cliente.getByRole('link', { name: 'Voltar ao cardápio' }).click();
  await cliente.getByRole('link', { name: /Ver pedido/ }).click();
  await cliente.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(cliente.getByRole('heading', { level: 1, name: 'Pedido 1' })).toBeVisible();
}

test('o dono gera o código, a TV pareia e vê o pedido ao vivo; revogar desconecta a TV', async ({
  page: cliente,
  context: contexto,
  browser: navegador,
}) => {
  const restaurante = await semearRestaurante({
    nome: 'Fila na TV',
    pratos: [{ nome: 'Moqueca da casa', precoCentavos: 7900 }],
  });
  const painel = await entrarNoPainel(contexto, restaurante.painel.cookiesDaSessao);
  await painel.goto(`${URL_DO_PAINEL}/fila`);
  await painel.getByRole('link', { name: 'Telas da fila' }).click();
  await painel.getByLabel('Nome da TV').fill('TV da cozinha');
  await painel.getByRole('button', { name: 'Gerar código' }).click();
  const codigo = (await painel.getByText(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/).textContent()) ?? '';
  await semViolacoesDeAcessibilidade(painel);
  await demonstrar(painel, '04-codigo-da-tv', 'm13');

  const tv = await (await navegador.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
  await tv.goto(`${URL_DO_PAINEL}/tv`);
  await tv.getByLabel('Código da TV').fill(codigo.toLowerCase());
  await tv.getByRole('button', { name: 'Conectar' }).click();
  await expect(tv.getByText('Ao vivo', { exact: true })).toBeVisible();

  await pedirMoqueca(cliente, restaurante.caminho);
  const enviados = tv.getByRole('region', { name: 'Pedidos: Enviados' });
  await expect(enviados.getByText('Mesa 12 · Pedido 1')).toBeVisible();
  await expect(enviados.getByText('1x Moqueca da casa')).toBeVisible();
  await expect(tv.getByText(/R\$/)).toHaveCount(0);
  await semViolacoesDeAcessibilidade(tv);
  await demonstrar(tv, '05-fila-na-tv', 'm13');

  await painel.reload();
  await painel.getByRole('button', { name: 'Revogar TV da cozinha' }).click();
  await expect(painel.getByText('Nenhuma TV conectada.')).toBeVisible();
  await tv.reload();
  await expect(tv.getByRole('heading', { level: 1, name: 'Conectar esta TV à fila' })).toBeVisible();
});

test('código errado mostra o erro sem conectar', async ({ page: tv }) => {
  await tv.goto(`${URL_DO_PAINEL}/tv`);
  await tv.getByLabel('Código da TV').fill('ZZZZ-ZZZZ');
  await tv.getByRole('button', { name: 'Conectar' }).click();

  await expect(tv.getByText('Código inválido ou vencido. Gere outro no painel.')).toBeVisible();
  await semViolacoesDeAcessibilidade(tv);
});
