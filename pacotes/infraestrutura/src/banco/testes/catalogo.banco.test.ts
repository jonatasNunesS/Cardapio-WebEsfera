import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { FUNCOES_PRIVILEGIADAS } from '../../../../../banco/funcoes-privilegiadas.ts';
import { TABELAS_DE_SISTEMA } from '../../../../../banco/tabelas-de-sistema.ts';
import * as esquema from '../esquema/index.ts';
import { consultarComoAdmin } from './apoio.ts';
import { FABRICAS } from './fabricas/index.ts';

const PAPEIS_DA_APLICACAO = [
  'app_runtime',
  'app_sistema',
  'cardapio_api',
  'cardapio_worker',
  'cardapio_migracao',
  'cardapio_dono',
];
const TABELAS_SO_POR_FUNCAO = [
  'usuarios',
  'administradores',
  'codigos_recuperacao_admin',
  'sessoes',
  'tokens_redefinicao_senha',
  'tentativas_login',
];
const NOMES_DE_SISTEMA = TABELAS_DE_SISTEMA.map((tabela) => tabela.tabela);

async function tabelasDeRestaurante(): Promise<string[]> {
  const linhas = await consultarComoAdmin<{ tabela: string }>(
    `SELECT DISTINCT table_name AS tabela FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'restaurante_id'
     UNION SELECT 'restaurantes' ORDER BY 1`,
  );
  return linhas.map((linha) => linha.tabela);
}

interface PermissaoConcedida {
  readonly tabela: string;
  readonly permissao: string;
  readonly coluna: string | null;
}

async function permissoesDoSistema(): Promise<Record<string, string[]>> {
  const linhas = await consultarComoAdmin<PermissaoConcedida>(
    `SELECT c.relname AS tabela, a.privilege_type AS permissao, NULL AS coluna
       FROM pg_class c, aclexplode(c.relacl) a
      WHERE c.relnamespace = 'public'::regnamespace AND a.grantee = 'app_sistema'::regrole
     UNION ALL
     SELECT c.relname, a.privilege_type, att.attname
       FROM pg_attribute att JOIN pg_class c ON c.oid = att.attrelid, aclexplode(att.attacl) a
      WHERE c.relnamespace = 'public'::regnamespace AND a.grantee = 'app_sistema'::regrole`,
  );
  const porTabela = new Map<string, Map<string, string[]>>();
  for (const { tabela, permissao, coluna } of linhas) {
    const permissoes = porTabela.get(tabela) ?? new Map<string, string[]>();
    permissoes.set(permissao, coluna === null ? [] : [...(permissoes.get(permissao) ?? []), coluna]);
    porTabela.set(tabela, permissoes);
  }
  return Object.fromEntries(
    [...porTabela].map(([tabela, permissoes]) => [
      tabela,
      [...permissoes]
        .map(([permissao, colunas]) =>
          colunas.length === 0 ? permissao : `${permissao} (${colunas.sort().join(', ')})`,
        )
        .sort(),
    ]),
  );
}

const AUXILIARES_DAS_FUNCOES_PRIVILEGIADAS = [
  { objeto: 'funcao app.admin_completo(text)', dono: 'funcoes_privilegiadas' },
  { objeto: 'funcao app.admin_da_sessao(text,text[])', dono: 'funcoes_privilegiadas' },
];

describe('catálogo do banco', () => {
  it('1. toda tabela de restaurante tem RLS ligado, forçado e política com USING e WITH CHECK para app_runtime', async () => {
    const linhas = await consultarComoAdmin<{
      tabela: string;
      rls: boolean;
      forcado: boolean;
      politicas: number;
    }>(
      `SELECT c.relname AS tabela, c.relrowsecurity AS rls, c.relforcerowsecurity AS forcado,
              (SELECT count(*)::int FROM pg_policy p
                WHERE p.polrelid = c.oid AND p.polqual IS NOT NULL AND p.polwithcheck IS NOT NULL
                  AND 'app_runtime'::regrole::oid = ANY (p.polroles)) AS politicas
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = ANY ($1)`,
      [await tabelasDeRestaurante()],
    );
    expect(linhas.length).toBeGreaterThan(0);
    for (const linha of linhas) {
      expect(linha, linha.tabela).toMatchObject({ rls: true, forcado: true });
      expect(linha.politicas, linha.tabela).toBeGreaterThanOrEqual(1);
    }
  });

  it('1b. toda política declara o papel (TO) e tem USING e WITH CHECK', async () => {
    const politicas = await consultarComoAdmin<{
      nome: string;
      publico: boolean;
      usando: boolean;
      checa: boolean;
    }>(
      `SELECT polname AS nome, 0::oid = ANY (polroles) AS publico, polqual IS NOT NULL AS usando, polwithcheck IS NOT NULL AS checa
         FROM pg_policy`,
    );
    for (const politica of politicas) {
      expect(politica, politica.nome).toMatchObject({ publico: false, usando: true, checa: true });
    }
  });

  it('2. USING (true) só existe para app_sistema nas tabelas de sistema', async () => {
    const abertas = await consultarComoAdmin<{ tabela: string; papeis: string[] }>(
      `SELECT tablename AS tabela, roles::text[] AS papeis FROM pg_policies WHERE qual = 'true'`,
    );
    for (const politica of abertas) {
      expect(politica.papeis, politica.tabela).toEqual(['app_sistema']);
      expect(NOMES_DE_SISTEMA, politica.tabela).toContain(politica.tabela);
    }
  });

  it('3. papéis da aplicação não são superusuários nem têm BYPASSRLS, e todo objeto dos esquemas é do cardapio_dono', async () => {
    const papeis = await consultarComoAdmin<{
      nome: string;
      superusuario: boolean;
      ignoraRls: boolean;
      login: boolean;
    }>(
      `SELECT rolname AS nome, rolsuper AS superusuario, rolbypassrls AS "ignoraRls", rolcanlogin AS login
         FROM pg_roles WHERE rolname = ANY ($1) OR rolname = 'funcoes_privilegiadas'`,
      [PAPEIS_DA_APLICACAO],
    );
    expect(papeis).toHaveLength(PAPEIS_DA_APLICACAO.length + 1);
    for (const papel of papeis) {
      const esperado =
        papel.nome === 'funcoes_privilegiadas' ? { ignoraRls: true, login: false } : { ignoraRls: false };
      expect(papel, papel.nome).toMatchObject({ superusuario: false, ...esperado });
    }
    const errados = await consultarComoAdmin<{ objeto: string; dono: string }>(
      `SELECT objeto, dono FROM (
         SELECT format('%s %s.%s', c.relkind, n.nspname, c.relname) AS objeto, pg_get_userbyid(c.relowner) AS dono
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname IN ('public', 'app', 'migracoes')
         UNION ALL
         SELECT format('funcao %s', p.oid::regprocedure), pg_get_userbyid(p.proowner)
           FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname IN ('public', 'app', 'migracoes') AND NOT p.prosecdef
         UNION ALL
         SELECT format('tipo %s.%s', n.nspname, t.typname), pg_get_userbyid(t.typowner)
           FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
          WHERE n.nspname IN ('public', 'app', 'migracoes')
            AND (t.typtype IN ('e', 'd', 'r', 'm') OR (t.typtype = 'c'
              AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = t.typrelid AND c.relkind = 'c')))
         UNION ALL
         SELECT format('esquema %s', nspname), pg_get_userbyid(nspowner)
           FROM pg_namespace WHERE nspname IN ('app', 'migracoes')
       ) objetos
       WHERE dono <> 'cardapio_dono' ORDER BY objeto`,
    );
    expect(errados).toEqual(AUXILIARES_DAS_FUNCOES_PRIVILEGIADAS);
  });

  it.each(['cardapio_api', 'cardapio_worker'])(
    '3b. %s não é membro, direto ou indireto, de cardapio_dono, cardapio_migracao nem funcoes_privilegiadas',
    async (usuario) => {
      const linhas = await consultarComoAdmin<{ papel: string }>(
        `WITH RECURSIVE herdados (papel) AS (
           SELECT m.roleid FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = $1
           UNION
           SELECT m.roleid FROM pg_auth_members m JOIN herdados h ON m.member = h.papel
         )
         SELECT r.rolname::text AS papel FROM herdados h JOIN pg_roles r ON r.oid = h.papel ORDER BY 1`,
        [usuario],
      );
      const papeis = linhas.map((linha) => linha.papel);
      const esperados = usuario === 'cardapio_api' ? ['app_runtime'] : ['app_runtime', 'app_sistema'];

      expect(papeis).toEqual(esperados);
      for (const proibido of ['cardapio_dono', 'cardapio_migracao', 'funcoes_privilegiadas']) {
        const [membro] = await consultarComoAdmin<{ membro: boolean }>(
          "SELECT pg_has_role($1, $2, 'MEMBER') AS membro",
          [usuario, proibido],
        );
        expect(membro?.membro, `${usuario} em ${proibido}`).toBe(false);
      }
    },
  );

  it('4. app_sistema só tem permissão nas tabelas de sistema', async () => {
    const permissoes = await consultarComoAdmin<{ tabela: string }>(
      `SELECT table_name AS tabela FROM information_schema.role_table_grants WHERE grantee = 'app_sistema'
       UNION SELECT table_name FROM information_schema.column_privileges WHERE grantee = 'app_sistema'`,
    );
    expect(permissoes.length).toBeGreaterThan(0);
    for (const permissao of permissoes) {
      expect(NOMES_DE_SISTEMA).toContain(permissao.tabela);
    }
  });

  it('4b. app_sistema tem exatamente as permissões da lista, nem uma a mais', async () => {
    const concedidas = await permissoesDoSistema();
    const esperadas = Object.fromEntries(
      TABELAS_DE_SISTEMA.map((tabela) => [tabela.tabela, [...tabela.permissoes].sort()]),
    );
    expect(concedidas).toEqual(esperadas);
  });

  it('5. as funções SECURITY DEFINER são exatamente as da lista, com search_path fixo e execução restrita', async () => {
    const funcoes = await consultarComoAdmin<{
      assinatura: string;
      dono: string;
      configuracao: string[] | null;
      publico: boolean;
      argumentos: string;
    }>(
      `SELECT p.oid::regprocedure::text AS assinatura, pg_get_userbyid(p.proowner) AS dono, p.proconfig AS configuracao,
              replace(pg_get_function_arguments(p.oid), 'timestamp with time zone', 'timestamptz') AS argumentos,
              has_function_privilege('public', p.oid, 'EXECUTE') AS publico
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE p.prosecdef AND n.nspname NOT IN ('pg_catalog', 'information_schema')`,
    );
    const esperadas = FUNCOES_PRIVILEGIADAS.map((funcao) => funcao.nome);
    expect(funcoes.map((funcao) => funcao.assinatura.split('(')[0]).sort()).toEqual([...esperadas].sort());
    for (const funcao of funcoes) {
      const declarada = FUNCOES_PRIVILEGIADAS.find((item) => funcao.assinatura.startsWith(`${item.nome}(`));
      expect(funcao, funcao.assinatura).toMatchObject({ dono: 'funcoes_privilegiadas', publico: false });
      expect(funcao.configuracao, funcao.assinatura).toContain('search_path=pg_catalog, pg_temp');
      expect(funcao.argumentos, funcao.assinatura).toBe(declarada?.argumentos);
      const [executores] = await consultarComoAdmin<{ papeis: string[] }>(
        `SELECT array_agg(r.rolname::text ORDER BY r.rolname) AS papeis FROM pg_roles r
          WHERE r.rolname IN ('app_runtime', 'app_sistema') AND has_function_privilege(r.oid, $1::regprocedure, 'EXECUTE')`,
        [funcao.assinatura],
      );
      expect(executores?.papeis ?? [], funcao.assinatura).toEqual(
        declarada?.papel === 'migracoes' ? [] : [declarada?.papel],
      );
    }
  });

  // O id de um usuário ou de um admin não é segredo: só o resumo do cookie prova quem chama.
  const RECEBEM_ID_DE_TITULAR: Readonly<Record<string, string>> = {
    'app.listar_vinculos':
      'Roda no login, depois da senha conferida e antes de existir sessão; devolve só ids de restaurante e papéis.',
    'app.criar_sessao':
      'Cria a sessão depois de senha e TOTP conferidos no app; o banco não tem como conferir argon2 nem o segredo cifrado.',
  };

  it('5b. nenhuma função privilegiada recebe o id de um usuário ou de um admin, salvo as exceções com motivo', () => {
    const recebem = FUNCOES_PRIVILEGIADAS.filter((funcao) =>
      /\bp_(usuario|administrador|titular)_id\b/.test(funcao.argumentos),
    ).map((funcao) => funcao.nome);
    expect(recebem).toEqual(Object.keys(RECEBEM_ID_DE_TITULAR));
  });

  it.each(TABELAS_SO_POR_FUNCAO)(
    '7. app_runtime e app_sistema não têm permissão nenhuma em %s: só as funções privilegiadas chegam nela',
    async (tabela) => {
      const permissoes = await consultarComoAdmin<{ papel: string; permissao: string }>(
        `SELECT grantee AS papel, privilege_type AS permissao FROM information_schema.role_table_grants
          WHERE table_schema = 'public' AND table_name = $1 AND grantee IN ('app_runtime', 'app_sistema', 'PUBLIC')
         UNION
         SELECT grantee, privilege_type FROM information_schema.column_privileges
          WHERE table_schema = 'public' AND table_name = $1 AND grantee IN ('app_runtime', 'app_sistema', 'PUBLIC')`,
        [tabela],
      );
      expect(permissoes).toEqual([]);
    },
  );

  it('6. toda tabela de restaurante tem uma fábrica de dados de teste', async () => {
    const semFabrica = (await tabelasDeRestaurante()).filter(
      (tabela) => !FABRICAS.some((fabrica) => fabrica.tabela === tabela),
    );
    expect(semFabrica, `Tabelas sem fábrica em testes/fabricas: ${semFabrica.join(', ')}`).toEqual([]);
  });

  it('toda tabela do esquema public tem esquema Drizzle', async () => {
    const tabelas = await consultarComoAdmin<{ tabela: string }>(
      `SELECT table_name AS tabela FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`,
    );
    const noDrizzle = Object.values(esquema).map((tabela) => getTableConfig(tabela).name);
    expect(tabelas.map((linha) => linha.tabela)).toEqual([...noDrizzle].sort());
  });

  it('o esquema Drizzle tem as mesmas colunas do banco', async () => {
    for (const tabela of Object.values(esquema)) {
      const configuracao = getTableConfig(tabela);
      const colunas = await consultarComoAdmin<{ coluna: string }>(
        `SELECT column_name AS coluna FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY 1`,
        [configuracao.name],
      );
      expect(configuracao.columns.map((coluna) => coluna.name).sort(), configuracao.name).toEqual(
        colunas.map((linha) => linha.coluna),
      );
    }
  });
});
