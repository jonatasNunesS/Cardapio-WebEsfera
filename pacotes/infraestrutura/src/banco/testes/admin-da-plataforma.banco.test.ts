import { sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AcessoAoBanco } from '../banco.ts';
import { criarRepositorioDaGestao } from '../plataforma/repositorio-da-gestao.ts';
import { criarRepositorioDeSuporte } from '../plataforma/repositorio-de-suporte.ts';
import {
  abrirBanco,
  consultarComoAdmin,
  criarRestauranteDeTeste,
  criarSessaoDeAdminDeTeste,
  sufixoUnico,
} from './apoio.ts';

const HASH = '$argon2id$v=19$m=19456,t=2,p=1$ZmFicmljYQ$ZmFicmljYQ';
const MINUTO = 60_000;

let banco: AcessoAoBanco;
let a = { id: '', slug: '' };
let b = { id: '', slug: '' };
let admin = { administradorId: '', hashSessao: '' };
let emailDoDono = '';

async function novoAdmin(): Promise<string> {
  const [linha] = await consultarComoAdmin<{ id: string }>(
    `INSERT INTO administradores (nome, email, hash_senha, papel, segredo_totp_cifrado)
     VALUES ('Ops', $1, $2, 'dono_plataforma', 'cifrado') RETURNING id`,
    [`ops-${sufixoUnico()}@webesfera.com.br`, HASH],
  );
  return linha?.id ?? '';
}

async function vincularDono(restauranteId: string): Promise<string> {
  const email = `dono-${sufixoUnico()}@exemplo.com.br`;
  const [dono] = await consultarComoAdmin<{ id: string }>(
    'INSERT INTO usuarios (nome, email, hash_senha) VALUES ($1, $2, $3) RETURNING id',
    ['Ana Dona', email, HASH],
  );
  await consultarComoAdmin(
    "INSERT INTO vinculos (restaurante_id, usuario_id, papel) VALUES ($1, $2, 'dono')",
    [restauranteId, dono?.id],
  );
  return email;
}

function auditoriaDe(restauranteId: string) {
  return consultarComoAdmin<{ acao: string; motivo: string | null; antes: unknown; depois: unknown }>(
    'SELECT acao, motivo, antes, depois FROM auditoria WHERE restaurante_id = $1 ORDER BY criado_em, id',
    [restauranteId],
  );
}

beforeAll(async () => {
  banco = abrirBanco('api');
  a = await criarRestauranteDeTeste(banco);
  b = await criarRestauranteDeTeste(banco);
  emailDoDono = await vincularDono(a.id);
  const administradorId = await novoAdmin();
  admin = { administradorId, hashSessao: await criarSessaoDeAdminDeTeste(administradorId) };
});

afterAll(async () => {
  await banco.encerrar();
});

describe('troca de slug pelo admin', () => {
  const gestao = () => criarRepositorioDaGestao(banco);

  it('troca, guarda o histórico, sobe a versão do cardápio e audita antes, depois e motivo', async () => {
    const restaurante = await criarRestauranteDeTeste(banco);
    const novo = `novo-${sufixoUnico()}`;
    const [antes] = await consultarComoAdmin<{ versao: string }>(
      'SELECT versao_cardapio AS versao FROM restaurantes WHERE id = $1',
      [restaurante.id],
    );

    expect(
      await gestao().trocarSlug(
        admin,
        restaurante.id,
        { slugNovo: novo, motivo: 'Mudou de nome' },
        new Date(),
      ),
    ).toBe('trocado');

    const [depois] = await consultarComoAdmin<{ slug: string; versao: string }>(
      'SELECT slug, versao_cardapio AS versao FROM restaurantes WHERE id = $1',
      [restaurante.id],
    );
    expect(depois?.slug).toBe(novo);
    expect(Number(depois?.versao)).toBe(Number(antes?.versao) + 1);
    expect(await auditoriaDe(restaurante.id)).toContainEqual({
      acao: 'restaurante.trocar_slug',
      motivo: 'Mudou de nome',
      antes: { slug: restaurante.slug },
      depois: { slug: novo },
    });
    const detalhe = await gestao().detalhe(admin, restaurante.id, new Date());
    expect(detalhe?.slugsAnteriores.map((item) => item.slug)).toEqual([restaurante.slug]);
  });

  it('o link impresso com o slug antigo resolve a mesma mesa, com redirecionamento', async () => {
    const restaurante = await criarRestauranteDeTeste(banco);
    const [mesa] = await consultarComoAdmin<{ id: string; codigo: string }>(
      'INSERT INTO mesas (restaurante_id, numero, codigo) VALUES ($1, 7, $2) RETURNING id, codigo',
      [restaurante.id, uuidv7().replaceAll('-', '').slice(0, 22)],
    );
    const novo = `novo-${sufixoUnico()}`;
    await gestao().trocarSlug(admin, restaurante.id, { slugNovo: novo, motivo: 'Mudou de nome' }, new Date());

    const [resolvida] = await banco.semRestaurante(
      'teste',
      async (transacao) =>
        (
          await transacao.execute<{ situacao: string; mesa_id: string; slug_atual: string }>(
            sql`SELECT * FROM app.resolver_mesa(${restaurante.slug}, 7, ${mesa?.codigo ?? ''})`,
          )
        ).rows,
    );
    expect(resolvida).toMatchObject({ situacao: 'redirecionar', mesa_id: mesa?.id, slug_atual: novo });
  });

  it('recusa slug que é ou foi de outro restaurante, sem mudar nada', async () => {
    const restaurante = await criarRestauranteDeTeste(banco);
    expect(
      await gestao().trocarSlug(admin, restaurante.id, { slugNovo: b.slug, motivo: 'Tentativa' }, new Date()),
    ).toBe('ocupado');
    const [linha] = await consultarComoAdmin<{ slug: string }>(
      'SELECT slug FROM restaurantes WHERE id = $1',
      [restaurante.id],
    );
    expect(linha?.slug).toBe(restaurante.slug);
    expect(await auditoriaDe(restaurante.id)).toEqual([]);
  });

  it('o mesmo slug é igual; voltar a um slug antigo do próprio restaurante é permitido', async () => {
    const restaurante = await criarRestauranteDeTeste(banco);
    const novo = `novo-${sufixoUnico()}`;
    expect(
      await gestao().trocarSlug(
        admin,
        restaurante.id,
        { slugNovo: restaurante.slug, motivo: 'Nada' },
        new Date(),
      ),
    ).toBe('igual');
    await gestao().trocarSlug(admin, restaurante.id, { slugNovo: novo, motivo: 'Ida' }, new Date());
    expect(
      await gestao().trocarSlug(
        admin,
        restaurante.id,
        { slugNovo: restaurante.slug, motivo: 'Volta' },
        new Date(),
      ),
    ).toBe('trocado');
  });
});

describe('acesso de suporte', () => {
  const suporte = () => criarRepositorioDeSuporte(banco);
  const novo = (agora: Date) => ({
    motivo: 'Dono pediu ajuda',
    iniciadoEm: agora,
    expiraEm: new Date(agora.getTime() + 30 * MINUTO),
  });

  it('abre com auditoria e contato do dono; um segundo pedido devolve o mesmo acesso', async () => {
    const agora = new Date();
    const inicio = await suporte().iniciar(admin, a.id, novo(agora));
    expect(inicio).toMatchObject({ tipo: 'iniciado', dono: { nome: 'Ana Dona', email: emailDoDono } });
    const segundo = await suporte().iniciar(admin, a.id, novo(new Date(agora.getTime() + MINUTO)));
    expect(segundo.tipo).toBe('ja-ativo');
    expect(segundo.acesso.id).toBe(inicio.acesso.id);
    expect((await auditoriaDe(a.id)).filter((linha) => linha.acao === 'suporte.iniciar')).toHaveLength(1);
  });

  it('ler e revelar gravam auditoria; depois de 30 minutos, nada é lido', async () => {
    const agora = new Date();
    await suporte().iniciar(admin, a.id, novo(agora));

    const lido = await suporte().ler(admin, a.id, agora);
    expect(lido?.dono?.email).toBe(emailDoDono);
    expect(await suporte().revelarEmailDoDono(admin, a.id, agora)).toBe(emailDoDono);
    const acoes = (await auditoriaDe(a.id)).map((linha) => linha.acao);
    expect(acoes).toContain('suporte.consultar');
    expect(acoes).toContain('suporte.revelar_email_do_dono');

    const depois = new Date(agora.getTime() + 31 * MINUTO);
    expect(await suporte().ler(admin, a.id, depois)).toBeNull();
    expect(await suporte().revelarEmailDoDono(admin, a.id, depois)).toBeNull();
  });

  it('encerrar fecha e audita; o painel do restaurante vê o registro, o de outro não', async () => {
    const agora = new Date();
    await suporte().iniciar(admin, a.id, novo(agora));
    expect(await suporte().encerrar(admin, a.id, agora)).toBe(true);
    expect(await suporte().encerrar(admin, a.id, agora)).toBe(false);
    expect(await suporte().ler(admin, a.id, agora)).toBeNull();

    const deA = await suporte().listarDoRestaurante(a.id);
    expect(deA.length).toBeGreaterThan(0);
    expect(deA[0]).toMatchObject({ motivo: 'Dono pediu ajuda' });
    expect(await suporte().listarDoRestaurante(b.id)).toEqual([]);
    expect((await auditoriaDe(a.id)).map((linha) => linha.acao)).toContain('suporte.encerrar');
  });

  it('o detalhe mostra até quando o suporte vale e a auditoria do admin', async () => {
    const agora = new Date();
    const inicio = await suporte().iniciar(admin, a.id, novo(agora));
    const detalhe = await criarRepositorioDaGestao(banco).detalhe(admin, a.id, agora);
    expect(detalhe?.suporteAte?.getTime()).toBe(inicio.acesso.expiraEm.getTime());
    expect(detalhe?.auditoria.map((linha) => linha.acao)).toContain('suporte.iniciar');
  });
});

describe('ações sem restaurante', () => {
  it('cobranças de todos os restaurantes só para a sessão completa do admin', async () => {
    const gestao = criarRepositorioDaGestao(banco);
    expect(Array.isArray(await gestao.cobrancas(admin))).toBe(true);
    expect(await gestao.cobrancas({ ...admin, hashSessao: 'sessao-falsa' })).toEqual([]);
  });

  it('reprocessar job vai para a auditoria sem restaurante; ação fora da lista é recusada', async () => {
    const gestao = criarRepositorioDaGestao(banco);
    const jobId = `job-${sufixoUnico()}`;
    const acao = {
      acao: 'job.reprocessar' as const,
      entidade: 'job',
      depois: { fila: 'midia', jobId },
      motivo: 'Corrigido',
    };
    expect(await gestao.auditarPlataforma(admin, acao)).toBe(true);
    expect(await gestao.auditarPlataforma({ ...admin, hashSessao: 'sessao-falsa' }, acao)).toBe(false);
    const [gravada] = await consultarComoAdmin<{
      restaurante_id: string | null;
      autor_id: string;
      motivo: string;
    }>("SELECT restaurante_id, autor_id, motivo FROM auditoria WHERE depois->>'jobId' = $1", [jobId]);
    expect(gravada).toEqual({ restaurante_id: null, autor_id: admin.administradorId, motivo: 'Corrigido' });

    const outra = await banco.semRestaurante(
      'teste',
      async (transacao) =>
        (
          await transacao.execute<{ gravado: boolean }>(
            sql`SELECT app.admin_auditar_plataforma(${admin.hashSessao}, 'restaurante.apagar', 'x', '{}'::jsonb, 'x') AS gravado`,
          )
        ).rows,
    );
    expect(outra[0]?.gravado).toBe(false);
  });
});
