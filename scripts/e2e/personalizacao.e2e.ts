import { expect, test } from '@playwright/test';
import { rm } from 'node:fs/promises';
import { criarAmostras, type Amostras } from '../../pacotes/infraestrutura/src/testes.ts';
import { demonstrar, semViolacoesDeAcessibilidade } from './acessibilidade.ts';
import { donoComMesas } from './mesas-apoio.ts';
import { URL_DO_CARDAPIO } from './playwright.config.ts';

const ESPERA_DO_PROCESSAMENTO_MS = 90_000;

let amostras: Amostras;

test.beforeAll(async () => {
  amostras = await criarAmostras();
});

test.afterAll(async () => {
  await rm(amostras.pasta, { recursive: true, force: true });
});

test('dono muda o nome, envia a logo, vê a prévia fechada e publica; o cardápio mostra sem mudar o link', async ({
  page: pagina,
}) => {
  test.setTimeout(240_000);
  const slug = await donoComMesas(pagina, [1]);
  const linkDaMesa = (await pagina.locator('code').first().textContent()) ?? '';
  await pagina.getByRole('link', { name: 'Personalização' }).click();
  await expect(pagina.getByText('Tudo publicado')).toBeVisible();
  await expect(pagina.getByLabel('Nome do restaurante')).toHaveAccessibleDescription(
    `O endereço continua terminando em /${slug}, e os QR Codes não mudam.`,
  );

  await pagina.getByLabel('Nome do restaurante').fill('Casa Nova do Fogo');
  await pagina.getByLabel('Restaurante fechado').fill('Voltamos amanhã cedo.');
  await expect(pagina.getByText('Alterações não publicadas')).toBeVisible();
  await pagina.getByLabel('Enviar logo').setInputFiles(amostras.foto);
  await expect(pagina.getByRole('img', { name: 'Logo atual' })).toBeVisible({
    timeout: ESPERA_DO_PROCESSAMENTO_MS,
  });

  const previa = pagina.getByRole('region', { name: 'Prévia no celular' });
  await previa.getByRole('button', { name: 'Fechado' }).click();
  await expect(previa.getByText('Casa Nova do Fogo')).toBeVisible();
  await expect(previa.getByText(/Voltamos amanhã cedo\./)).toBeVisible();
  await semViolacoesDeAcessibilidade(pagina);
  await demonstrar(pagina, '01-previa-fechado', 'm14');

  await pagina.getByRole('button', { name: 'Publicar no cardápio' }).click();
  await expect(pagina.getByText('Publicado no cardápio.')).toBeVisible();
  await expect(pagina.getByText('Tudo publicado')).toBeVisible();

  const logo = await pagina.getByRole('img', { name: 'Logo atual' }).getAttribute('src');
  expect(new URL(logo ?? '').pathname).toMatch(
    /\/r\/[0-9a-f-]{36}\/midias\/[0-9a-f-]{36}\/imagem-\d+\.webp$/,
  );
  expect(new URL(linkDaMesa).pathname.split('/')[1]).toBe(slug);

  const mesa = new URL(linkDaMesa);
  await pagina.goto(`${URL_DO_CARDAPIO}${mesa.pathname}${mesa.search}`);
  await expect(pagina.getByText('Casa Nova do Fogo')).toBeVisible();
  await expect(pagina.getByRole('img', { name: 'Logo de Casa Nova do Fogo' })).toHaveAttribute(
    'src',
    logo ?? '',
  );
  await semViolacoesDeAcessibilidade(pagina);
  await demonstrar(pagina, '02-abertura-com-logo', 'm14');
});
