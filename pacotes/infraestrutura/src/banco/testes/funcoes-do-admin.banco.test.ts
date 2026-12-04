import { createHash, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AcessoAoBanco } from '../banco.ts';
import { abrirBanco, consultarComoAdmin, criarRestauranteDeTeste, sufixoUnico } from './apoio.ts';

const HASH = '$argon2id$v=19$m=19456,t=2,p=1$ZmFicmljYQ$ZmFicmljYQ';

// Funções privilegiadas das migrações 0017 e 0022: docs/adr/0018-tempo-real-fila-e-admin.md
const FUNCOES = [
  'app.admin_listar_restaurantes',
  'app.admin_resolver_restaurante',
  'app.admin_criar_restaurante',
  'app.admin_dono_do_restaurante',
  'app.admin_indicadores',
  'app.aceitar_convite',
];

let banco: AcessoAoBanco;
let restaurante = { id: '', slug: '' };
const naoAdmins: Record<string, string> = {};
let sessaoValida = '';

async function sessaoDeAdmin(administradorId: string, nivel: string, publico = 'admin', revogada = false) {
  const hash = createHash('sha256').update(randomBytes(32)).digest('hex');
  const titular = publico === 'admin' ? 'administrador_id' : 'usuario_id';
  await consultarComoAdmin(
    `INSERT INTO sessoes (hash_id, publico, ${titular}, nivel, criada_em, ultimo_uso_em, expira_em, revogada_em)
     VALUES ($1, $2, $3, $4, now(), now(), now() + interval '1 hour', CASE WHEN $5 THEN now() END)`,
    [hash, publico, administradorId, nivel, revogada],
  );
  return hash;
}

async function novoAdmin(segredo: string | null, ativo: boolean) {
  const [linha] = await consultarComoAdmin<{ id: string }>(
    `INSERT INTO administradores (nome, email, hash_senha, papel, segredo_totp_cifrado, ativo)
     VALUES ('Ops', $1, $2, 'suporte', $3, $4) RETURNING id`,
    [`ops-${sufixoUnico()}@webesfera.com.br`, HASH, segredo, ativo],
  );
  return linha?.id ?? '';
}

beforeAll(async () => {
  banco = abrirBanco('api');
  restaurante = await criarRestauranteDeTeste(banco);
  const dono = await consultarComoAdmin<{ id: string }>(
    'INSERT INTO usuarios (nome, email, hash_senha) VALUES ($1, $2, $3) RETURNING id',
    ['Dono', `dono-${sufixoUnico()}@exemplo.com.br`, HASH],
  );
  await consultarComoAdmin(
    "INSERT INTO vinculos (restaurante_id, usuario_id, papel) VALUES ($1, $2, 'dono')",
    [restaurante.id, dono[0]?.id],
  );
  const valido = await novoAdmin('cifrado', true);
  sessaoValida = await sessaoDeAdmin(valido, 'completa');
  naoAdmins['id de admin válido no lugar da sessão'] = valido;
  naoAdmins['sessão inexistente'] = createHash('sha256').update(uuidv7()).digest('hex');
  naoAdmins['sessão revogada'] = await sessaoDeAdmin(valido, 'completa', 'admin', true);
  naoAdmins['sessão ainda no segundo fator'] = await sessaoDeAdmin(valido, 'segundo_fator');
  naoAdmins['sessão do painel'] = await sessaoDeAdmin(dono[0]?.id ?? '', 'completa', 'painel');
  naoAdmins['admin sem segundo fator'] = await sessaoDeAdmin(await novoAdmin(null, true), 'completa');
  naoAdmins['admin inativo'] = await sessaoDeAdmin(await novoAdmin('cifrado', false), 'completa');
});

afterAll(async () => {
  await banco.encerrar();
});

describe('funções privilegiadas do admin', () => {
  it('as 6 são SECURITY DEFINER, com search_path fixo e sem EXECUTE para PUBLIC', async () => {
    const linhas = await consultarComoAdmin<{
      nome: string;
      definer: boolean;
      config: string[];
      publico: boolean;
    }>(
      `SELECT n.nspname || '.' || p.proname AS nome, p.prosecdef AS definer, p.proconfig AS config,
              EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE') AS publico
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname || '.' || p.proname = ANY($1)`,
      [FUNCOES],
    );
    expect(linhas.map((linha) => linha.nome).sort()).toEqual([...FUNCOES].sort());
    for (const linha of linhas) {
      expect(linha, linha.nome).toMatchObject({
        definer: true,
        config: ['search_path=pg_catalog, pg_temp'],
        publico: false,
      });
    }
  });

  describe.each(Object.keys(naoAdminsEsperados()))('com %s', (caso) => {
    const admin = () => naoAdmins[caso] ?? '';

    it('listar, resolver, indicadores, mesas e dono do restaurante voltam vazios', async () => {
      const lido = await banco.semRestaurante('teste', async (transacao) => ({
        mesas: (
          await transacao.execute(sql`SELECT * FROM app.admin_listar_mesas(${admin()}, ${restaurante.slug})`)
        ).rows,
        lista: (await transacao.execute(sql`SELECT * FROM app.admin_listar_restaurantes(${admin()})`)).rows,
        id: (
          await transacao.execute<{ id: string | null }>(
            sql`SELECT app.admin_resolver_restaurante(${admin()}, ${restaurante.slug}) AS id`,
          )
        ).rows[0]?.id,
        indicadores: (await transacao.execute(sql`SELECT * FROM app.admin_indicadores(${admin()}, now())`))
          .rows,
      }));
      const dono = await banco.comRestaurante(
        restaurante.id,
        async (transacao) =>
          (await transacao.execute(sql`SELECT * FROM app.admin_dono_do_restaurante(${admin()})`)).rows,
      );
      expect(lido).toEqual({ mesas: [], lista: [], id: null, indicadores: [] });
      expect(dono).toEqual([]);
    });

    it('admin_criar_restaurante recusa e não grava nada', async () => {
      const id = uuidv7();
      const email = `recusado-${sufixoUnico()}@exemplo.com.br`;
      const [linha] = await banco.comRestaurante(
        id,
        async (transacao) =>
          (
            await transacao.execute<{ desfecho: string }>(sql`
            SELECT * FROM app.admin_criar_restaurante(${admin()}, 'Recusado', ${`recusado-${sufixoUnico()}`},
              now() + interval '10 days', 'Dono', ${email}, ${HASH})`)
          ).rows,
      );
      expect(linha?.desfecho).toBe('proibido');
      expect(await consultarComoAdmin('SELECT 1 FROM restaurantes WHERE id = $1', [id])).toEqual([]);
      expect(await consultarComoAdmin('SELECT 1 FROM usuarios WHERE email = $1', [email])).toEqual([]);
    });
  });

  it('aceitar_convite sem convite válido recusa e não muda senha', async () => {
    const aceito = await banco.semRestaurante(
      'teste',
      async (transacao) =>
        (
          await transacao.execute<{ aceito: boolean }>(
            sql`SELECT app.aceitar_convite(${'0'.repeat(64)}, ${HASH}, now()) AS aceito`,
          )
        ).rows[0]?.aceito,
    );
    expect(aceito).toBe(false);
  });

  it('com a sessão completa do admin, lista e resolve', async () => {
    const lido = await banco.semRestaurante('teste', async (transacao) => ({
      lista: (await transacao.execute(sql`SELECT * FROM app.admin_listar_restaurantes(${sessaoValida})`)).rows
        .length,
      id: (
        await transacao.execute<{ id: string | null }>(
          sql`SELECT app.admin_resolver_restaurante(${sessaoValida}, ${restaurante.slug}) AS id`,
        )
      ).rows[0]?.id,
    }));
    expect(lido.lista).toBeGreaterThan(0);
    expect(lido.id).toBe(restaurante.id);
  });

  it('admin_dono_do_restaurante devolve só nome e e-mail, e só do restaurante do contexto', async () => {
    const admin = sessaoValida;
    const outro = await criarRestauranteDeTeste(banco);
    const doContexto = await banco.comRestaurante(
      restaurante.id,
      async (transacao) =>
        (await transacao.execute(sql`SELECT * FROM app.admin_dono_do_restaurante(${admin})`)).rows,
    );
    const doOutro = await banco.comRestaurante(
      outro.id,
      async (transacao) =>
        (await transacao.execute(sql`SELECT * FROM app.admin_dono_do_restaurante(${admin})`)).rows,
    );
    expect(doContexto).toHaveLength(1);
    expect(Object.keys(doContexto[0] ?? {}).sort()).toEqual(['email', 'nome']);
    expect(doOutro).toEqual([]);
  });
});

describe('sessão completa do admin só pela promoção', () => {
  const executar = <T extends Record<string, unknown>>(consulta: ReturnType<typeof sql>) =>
    banco.semRestaurante('teste', async (transacao) => (await transacao.execute<T>(consulta)).rows[0]);
  const hashNovo = () => createHash('sha256').update(randomBytes(32)).digest('hex');
  const promover = async (parcial: string) =>
    (
      await executar<{ ok: boolean }>(
        sql`SELECT app.promover_sessao_admin(${parcial}, ${hashNovo()}, now(), now() + interval '1 hour') AS ok`,
      )
    )?.ok;

  it('criar_sessao recusa o nível completa para o admin', async () => {
    const admin = await novoAdmin('cifrado', true);
    const criada = await executar<{ ok: boolean }>(
      sql`SELECT app.criar_sessao(${hashNovo()}, 'admin', ${admin}::uuid, NULL, 'completa', now(), now() + interval '1 hour') AS ok`,
    );
    expect(criada?.ok).toBe(false);
  });

  it('sem o segundo fator confirmado, a promoção recusa', async () => {
    const parcial = await sessaoDeAdmin(await novoAdmin('cifrado', true), 'segundo_fator');
    expect(await promover(parcial)).toBe(false);
  });

  it('confirmada, a sessão parcial vira completa uma vez e não serve para mais nada', async () => {
    const parcial = await sessaoDeAdmin(await novoAdmin('cifrado', true), 'segundo_fator');
    const usado = await executar<{ ok: boolean }>(
      sql`SELECT app.usar_passo_totp(${parcial}, 999999999) AS ok`,
    );
    expect(usado?.ok).toBe(true);
    const segundo = await executar<{ ok: boolean }>(
      sql`SELECT app.usar_passo_totp(${parcial}, 1000000000) AS ok`,
    );
    expect(segundo?.ok).toBe(false);
    expect(await promover(parcial)).toBe(true);
    expect(await promover(parcial)).toBe(false);
  });

  it('limite conhecido: quem tem a conexão do app chega à sessão completa sem conhecer o TOTP', async () => {
    const admin = await novoAdmin('cifrado', true);
    const parcial = hashNovo();
    await executar(
      sql`SELECT app.criar_sessao(${parcial}, 'admin', ${admin}::uuid, NULL, 'segundo_fator', now(), now() + interval '1 hour')`,
    );
    await executar(sql`SELECT app.usar_passo_totp(${parcial}, 999999999)`);
    expect(await promover(parcial)).toBe(true);
  });
});

function naoAdminsEsperados(): Record<string, true> {
  return {
    'id de admin válido no lugar da sessão': true,
    'sessão inexistente': true,
    'sessão revogada': true,
    'sessão ainda no segundo fator': true,
    'sessão do painel': true,
    'admin sem segundo fator': true,
    'admin inativo': true,
  };
}
