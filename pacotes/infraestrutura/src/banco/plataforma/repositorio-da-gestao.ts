import type {
  AcessoDoAdmin,
  DesfechoDaTrocaDeSlug,
  DetalheDoRestaurante,
  RepositorioDaGestao,
  TrocaDeSlug,
} from '@cardapio/aplicacao';
import type { SituacaoDoRestaurante } from '@cardapio/dominio';
import { sql } from 'drizzle-orm';
import type { AcessoAoBanco, Transacao } from '../banco.ts';

const DIAS_DE_USO = 30;
const LINHAS_DA_AUDITORIA = 30;

interface LinhaDoDetalhe extends Record<string, unknown> {
  readonly nome: string;
  readonly slug: string;
  readonly situacao: SituacaoDoRestaurante;
  readonly suspenso: boolean;
  readonly teste_termina_em: string;
  readonly criado_em: string;
  readonly mesas_ativas: number;
  readonly pratos: number;
  readonly pedidos: number;
  readonly midias_com_falha: number;
  readonly suporte_ate: string | null;
}

const iso = (data: Date) => data.toISOString();
const data = (valor: string | null) => (valor === null ? null : new Date(valor));

async function lerDetalhe(
  transacao: Transacao,
  acesso: AcessoDoAdmin,
  agora: Date,
): Promise<DetalheDoRestaurante | null> {
  const { rows } = await transacao.execute<LinhaDoDetalhe>(sql`
    SELECT r.nome, r.slug, r.situacao, r.teste_termina_em, r.criado_em,
           EXISTS (SELECT 1 FROM suspensoes_restaurante s WHERE s.reativada_em IS NULL) AS suspenso,
           (SELECT count(*) FROM mesas WHERE ativa)::integer AS mesas_ativas,
           (SELECT count(*) FROM pratos WHERE removido_em IS NULL)::integer AS pratos,
           (SELECT count(*) FROM pedidos
             WHERE criado_em > ${iso(agora)}::timestamptz - make_interval(days => ${DIAS_DE_USO}))::integer AS pedidos,
           (SELECT count(*) FROM midias WHERE situacao = 'falhou' AND descartada_em IS NULL)::integer AS midias_com_falha,
           (SELECT max(expira_em) FROM acessos_suporte
             WHERE administrador_id = ${acesso.administradorId} AND encerrado_em IS NULL
               AND expira_em > ${iso(agora)}::timestamptz) AS suporte_ate
      FROM restaurantes r WHERE r.id = app.restaurante_atual()`);
  const [linha] = rows;
  if (linha === undefined) {
    return null;
  }
  const slugs = await transacao.execute<{ slug: string; criado_em: string }>(sql`
    SELECT slug, criado_em FROM historico_slugs WHERE slug <> ${linha.slug} ORDER BY criado_em DESC`);
  const auditoria = await transacao.execute<{
    acao: string;
    motivo: string | null;
    autor_tipo: DetalheDoRestaurante['auditoria'][number]['autor'];
    criado_em: string;
  }>(sql`
    SELECT acao, motivo, autor_tipo, criado_em FROM auditoria
     WHERE autor_tipo IN ('administrador', 'sistema')
     ORDER BY criado_em DESC, id DESC LIMIT ${LINHAS_DA_AUDITORIA}`);
  return {
    nome: linha.nome,
    slug: linha.slug,
    situacao: linha.situacao,
    suspenso: linha.suspenso,
    testeTerminaEm: new Date(linha.teste_termina_em),
    criadoEm: new Date(linha.criado_em),
    uso: {
      mesasAtivas: linha.mesas_ativas,
      pratosPublicados: linha.pratos,
      pedidos30Dias: linha.pedidos,
      midiasComFalha: linha.midias_com_falha,
    },
    slugsAnteriores: slugs.rows.map((item) => ({ slug: item.slug, criadoEm: new Date(item.criado_em) })),
    suporteAte: data(linha.suporte_ate),
    auditoria: auditoria.rows.map((item) => ({
      acao: item.acao,
      motivo: item.motivo,
      autor: item.autor_tipo,
      criadoEm: new Date(item.criado_em),
    })),
  };
}

async function reservarSlug(transacao: Transacao, slugNovo: string): Promise<boolean> {
  const inserido = await transacao.execute<{ id: string }>(sql`
    INSERT INTO historico_slugs (restaurante_id, slug) VALUES (app.restaurante_atual(), ${slugNovo})
    ON CONFLICT (slug) DO NOTHING RETURNING id`);
  if (inserido.rows.length > 0) {
    return true;
  }
  const doProprio = await transacao.execute(sql`SELECT 1 FROM historico_slugs WHERE slug = ${slugNovo}`);
  return doProprio.rows.length > 0;
}

async function trocarNoContexto(
  transacao: Transacao,
  acesso: AcessoDoAdmin,
  troca: TrocaDeSlug,
  agora: Date,
): Promise<DesfechoDaTrocaDeSlug> {
  const atual = await transacao.execute<{ id: string; slug: string }>(
    sql`SELECT id, slug FROM restaurantes WHERE id = app.restaurante_atual() FOR UPDATE`,
  );
  const [restaurante] = atual.rows;
  if (restaurante === undefined || restaurante.slug === troca.slugNovo) {
    return 'igual';
  }
  if (!(await reservarSlug(transacao, troca.slugNovo))) {
    return 'ocupado';
  }
  await transacao.execute(sql`
    UPDATE restaurantes SET slug = ${troca.slugNovo}, versao_cardapio = versao_cardapio + 1,
           atualizado_em = ${iso(agora)}::timestamptz
     WHERE id = app.restaurante_atual()`);
  await transacao.execute(sql`
    INSERT INTO auditoria (restaurante_id, autor_tipo, autor_id, acao, entidade, entidade_id, antes, depois, motivo)
    VALUES (app.restaurante_atual(), 'administrador', ${acesso.administradorId}, 'restaurante.trocar_slug',
            'restaurante', ${restaurante.id}, jsonb_build_object('slug', ${restaurante.slug}::text),
            jsonb_build_object('slug', ${troca.slugNovo}::text), ${troca.motivo})`);
  return 'trocado';
}

export function criarRepositorioDaGestao(banco: AcessoAoBanco): RepositorioDaGestao {
  return {
    detalhe: (acesso, restauranteId, agora) =>
      banco.comRestaurante(restauranteId, (transacao) => lerDetalhe(transacao, acesso, agora)),
    trocarSlug: (acesso, restauranteId, troca, agora) =>
      banco.comRestaurante(restauranteId, (transacao) => trocarNoContexto(transacao, acesso, troca, agora)),
    cobrancas: (acesso) =>
      banco.semRestaurante('adminListarCobrancas', async (transacao) => {
        const { rows } = await transacao.execute<{
          restaurante_nome: string;
          slug: string;
          situacao: string;
          valor_centavos: number;
          vence_em: string;
          paga_em: string | null;
        }>(sql`SELECT * FROM app.admin_listar_cobrancas(${acesso.hashSessao})`);
        return rows.map((linha) => ({
          restaurante: linha.restaurante_nome,
          slug: linha.slug,
          situacao: linha.situacao,
          valorCentavos: linha.valor_centavos,
          venceEm: new Date(linha.vence_em),
          pagaEm: data(linha.paga_em),
        }));
      }),
    auditarPlataforma: (acesso, acao) =>
      banco.semRestaurante('adminAuditarPlataforma', async (transacao) => {
        const { rows } = await transacao.execute<{ gravado: boolean }>(sql`
          SELECT app.admin_auditar_plataforma(${acesso.hashSessao}, ${acao.acao}, ${acao.entidade},
                 ${JSON.stringify(acao.depois)}::jsonb, ${acao.motivo}) AS gravado`);
        return rows[0]?.gravado === true;
      }),
  };
}
