import { createHash, randomBytes } from 'node:crypto';
import {
  ROTAS_DA_GESTAO as ROTAS,
  ROTAS_DAS_MESAS_NO_PAINEL as MESAS,
  ROTAS_DO_ADMIN,
  ROTAS_DO_CARDAPIO_PUBLICO,
  ROTAS_DO_SUPORTE_NO_PAINEL,
  rotaCom,
  type RespostaAcessosDeSuporte,
  type RespostaDetalheDoRestaurante,
  type RespostaJobsComFalha,
  type RespostaLeituraDeSuporte,
  type RespostaMesasDoPainel,
  type RespostaSessaoDeMesa,
} from '@cardapio/contratos';
import { consultarComUrl } from '@cardapio/infraestrutura/testes';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { COOKIES } from '../../http/cookies.ts';
import { comporApi } from '../index.ts';
import { ambienteDeTeste, HOSTS, ultimoEmailPara, uuidv7 } from './mesa-apoio.ts';
import { donoComRestaurante, ipUnico, Navegador } from './navegador.ts';

const HOST_DO_ADMIN = 'admin.localhost';
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$ZmFicmljYQ$ZmFicmljYQ';
let servidor: FastifyInstance;

const comoAdmin = <T extends Record<string, unknown>>(texto: string, valores: unknown[]) =>
  consultarComUrl<T>(inject('bancoDeTeste').urlAdmin, texto, valores);

function caminhoDo(link: string): string {
  const url = new URL(link);
  return `${url.pathname.replace(/^\/([^/]+)\/mesa\//, '/api/v1/cardapios/$1/mesa/')}${url.search}`;
}

async function adminLogado(): Promise<Navegador> {
  const [admin] = await comoAdmin<{ id: string }>(
    `INSERT INTO administradores (nome, email, hash_senha, papel, segredo_totp_cifrado, troca_de_senha_obrigatoria)
     VALUES ('Ops', $1, $2, 'dono_plataforma', 'cifrado', false) RETURNING id`,
    [`ops-${uuidv7()}@webesfera.com.br`, HASH],
  );
  const token = randomBytes(32).toString('base64url');
  await comoAdmin(
    `INSERT INTO sessoes (hash_id, publico, administrador_id, nivel, criada_em, ultimo_uso_em, expira_em)
     VALUES ($1, 'admin', $2, 'completa', now(), now(), now() + interval '1 hour')`,
    [createHash('sha256').update(token).digest('hex'), admin?.id],
  );
  const navegador = new Navegador(servidor, HOST_DO_ADMIN, ipUnico());
  navegador.cookies.set(COOKIES.admin, token);
  navegador.csrf = (await navegador.pedir('GET', ROTAS_DO_ADMIN.csrf)).json<{ token: string }>().token;
  return navegador;
}

beforeAll(async () => {
  servidor = comporApi(ambienteDeTeste());
  await servidor.ready();
});

afterAll(async () => {
  await servidor.close();
});

describe('troca de slug pelo admin', () => {
  it('o link impresso antigo continua abrindo a mesa certa, por redirecionamento 301', async () => {
    const dono = await donoComRestaurante(servidor, HOSTS.painel, 'Slug Antigo');
    await dono.navegador.pedir('POST', MESAS.mesas, { numero: 4, nome: null, area: null });
    await dono.navegador.pedir('POST', MESAS.mesas, { numero: 9, nome: null, area: null });
    const mesas = (await dono.navegador.pedir('GET', MESAS.mesas)).json<RespostaMesasDoPainel>().mesas;
    const impresso = mesas.find((mesa) => mesa.numero === 9)?.link ?? '';
    const admin = await adminLogado();
    const slugNovo = `novo-${uuidv7().slice(-8)}`;
    const rotaDaTroca = rotaCom(ROTAS.trocaDeSlug, { slug: dono.slug });

    const semConfirmar = await admin.pedir('POST', rotaDaTroca, {
      slugNovo,
      confirmacao: 'outro',
      motivo: 'Mudou',
    });
    const trocado = await admin.pedir('POST', rotaDaTroca, {
      slugNovo,
      confirmacao: slugNovo,
      motivo: 'Mudou',
    });

    expect(semConfirmar.json()).toMatchObject({ codigo: 'PLATAFORMA_TROCAR_SLUG_SEM_CONFIRMACAO' });
    expect(trocado.statusCode).toBe(200);
    expect(trocado.json()).toEqual({ slug: slugNovo });

    const cliente = new Navegador(servidor, HOSTS.cardapio, ipUnico());
    const antigo = await cliente.pedir('GET', caminhoDo(impresso));
    expect(antigo.statusCode).toBe(301);
    const destino = antigo.headers.location ?? '';
    expect(destino).toContain(`/api/v1/cardapios/${slugNovo}/mesa/9?c=`);
    const aberta = await cliente.pedir('GET', destino);
    expect(aberta.statusCode).toBe(200);
    expect(aberta.json<RespostaSessaoDeMesa>()).toMatchObject({ slug: slugNovo, numero: 9 });

    const cardapioAntigo = await cliente.pedir(
      'GET',
      rotaCom(ROTAS_DO_CARDAPIO_PUBLICO.cardapio, { slug: dono.slug }),
    );
    expect(cardapioAntigo.statusCode).toBe(301);

    const detalhe = (
      await admin.pedir('GET', rotaCom(ROTAS.restaurante, { slug: slugNovo }))
    ).json<RespostaDetalheDoRestaurante>();
    expect(detalhe.slugsAnteriores.map((item) => item.slug)).toEqual([dono.slug]);
    expect(detalhe.auditoria[0]).toMatchObject({ acao: 'restaurante.trocar_slug', motivo: 'Mudou' });
  });

  it('o dono do painel não chega às rotas do admin', async () => {
    const dono = await donoComRestaurante(servidor, HOSTS.painel, 'Sem Admin');
    const resposta = await dono.navegador.pedir('GET', rotaCom(ROTAS.restaurante, { slug: dono.slug }));
    expect(resposta.statusCode).toBe(404);
  });
});

describe('acesso de suporte', () => {
  it('abre com motivo, avisa o dono, mascara o e-mail, registra o revelar e aparece no painel', async () => {
    const dono = await donoComRestaurante(servidor, HOSTS.painel, 'Com Suporte');
    const admin = await adminLogado();
    const rota = rotaCom(ROTAS.suporte, { slug: dono.slug });

    expect((await admin.pedir('GET', rota)).json()).toMatchObject({
      codigo: 'PLATAFORMA_SUPORTE_SEM_ACESSO',
    });
    const aberto = await admin.pedir('POST', rota, { motivo: 'Dono pediu ajuda com pedidos' });
    expect(aberto.statusCode).toBe(201);
    expect(ultimoEmailPara(dono.email)).toMatchObject({ assunto: 'Acesso de suporte ao seu restaurante' });
    expect(ultimoEmailPara(dono.email)?.texto).toContain('Motivo: Dono pediu ajuda com pedidos');

    const lido = (await admin.pedir('GET', rota)).json<RespostaLeituraDeSuporte>();
    expect(lido.dono?.email).not.toBe(dono.email);
    expect(lido.dono?.email).toMatch(/^do\*\*\*@exemplo\.com\.br$/);
    const revelado = await admin.pedir('POST', rotaCom(ROTAS.emailDoDono, { slug: dono.slug }));
    expect(revelado.json()).toEqual({ email: dono.email });

    const doPainel = (
      await dono.navegador.pedir('GET', ROTAS_DO_SUPORTE_NO_PAINEL.acessos)
    ).json<RespostaAcessosDeSuporte>();
    expect(doPainel.acessos).toHaveLength(1);
    expect(doPainel.acessos[0]).toMatchObject({ motivo: 'Dono pediu ajuda com pedidos', encerradoEm: null });

    expect((await admin.pedir('DELETE', rota)).statusCode).toBe(204);
    expect((await admin.pedir('GET', rota)).statusCode).toBe(403);
    const acoes = (await admin.pedir('GET', rotaCom(ROTAS.restaurante, { slug: dono.slug })))
      .json<RespostaDetalheDoRestaurante>()
      .auditoria.map((item) => item.acao);
    expect(acoes).toEqual(
      expect.arrayContaining([
        'suporte.iniciar',
        'suporte.consultar',
        'suporte.revelar_email_do_dono',
        'suporte.encerrar',
      ]),
    );
  });

  it('o painel de outro restaurante não vê o acesso', async () => {
    const alvo = await donoComRestaurante(servidor, HOSTS.painel, 'Alvo');
    const outro = await donoComRestaurante(servidor, HOSTS.painel, 'Outro');
    const admin = await adminLogado();
    await admin.pedir('POST', rotaCom(ROTAS.suporte, { slug: alvo.slug }), { motivo: 'Conferir cardápio' });
    const lista = (
      await outro.navegador.pedir('GET', ROTAS_DO_SUPORTE_NO_PAINEL.acessos)
    ).json<RespostaAcessosDeSuporte>();
    expect(lista.acessos).toEqual([]);
  });
});

describe('falhas das filas', () => {
  it('lista e recusa reprocessar job que não existe, sem gravar auditoria', async () => {
    const admin = await adminLogado();
    const lista = await admin.pedir('GET', ROTAS.falhas);
    expect(lista.statusCode).toBe(200);
    expect(Array.isArray(lista.json<RespostaJobsComFalha>().jobs)).toBe(true);

    const jobId = `inexistente-${uuidv7()}`;
    const resposta = await admin.pedir('POST', rotaCom(ROTAS.reprocessamento, { fila: 'midia', jobId }), {
      motivo: 'Tentar de novo',
    });
    expect(resposta.statusCode).toBe(404);
    expect(await comoAdmin("SELECT 1 FROM auditoria WHERE depois->>'jobId' = $1", [jobId])).toEqual([]);
    const filaInvalida = await admin.pedir('POST', rotaCom(ROTAS.reprocessamento, { fila: 'outra', jobId }), {
      motivo: 'Tentar de novo',
    });
    expect(filaInvalida.statusCode).toBeGreaterThanOrEqual(400);
  });
});
