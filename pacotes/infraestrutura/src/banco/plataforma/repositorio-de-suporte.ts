import type {
  AcessoDeSuporte,
  AcessoDoAdmin,
  InicioDoSuporte,
  LeituraDeSuporte,
  NovoAcessoDeSuporte,
  RepositorioDeSuporte,
} from '@cardapio/aplicacao';
import { CODIGOS, ErroEstadoInconsistente } from '@cardapio/aplicacao';
import { sql } from 'drizzle-orm';
import type { AcessoAoBanco, Transacao } from '../banco.ts';

const LINHAS_DO_SUPORTE = 20;

interface LinhaDoAcesso extends Record<string, unknown> {
  readonly id: string;
  readonly motivo: string;
  readonly iniciado_em: string;
  readonly expira_em: string;
  readonly encerrado_em: string | null;
}

const iso = (data: Date) => data.toISOString();
const COLUNAS = sql`id, motivo, iniciado_em, expira_em, encerrado_em`;

function paraAcesso(linha: LinhaDoAcesso): AcessoDeSuporte {
  return {
    id: linha.id,
    motivo: linha.motivo,
    iniciadoEm: new Date(linha.iniciado_em),
    expiraEm: new Date(linha.expira_em),
    encerradoEm: linha.encerrado_em === null ? null : new Date(linha.encerrado_em),
  };
}

async function acessoAtivo(
  transacao: Transacao,
  acesso: AcessoDoAdmin,
  agora: Date,
): Promise<AcessoDeSuporte | null> {
  const { rows } = await transacao.execute<LinhaDoAcesso>(sql`
    SELECT ${COLUNAS} FROM acessos_suporte
     WHERE administrador_id = ${acesso.administradorId} AND encerrado_em IS NULL
       AND expira_em > ${iso(agora)}::timestamptz
     ORDER BY iniciado_em DESC LIMIT 1`);
  const [linha] = rows;
  return linha === undefined ? null : paraAcesso(linha);
}

async function auditar(
  transacao: Transacao,
  acesso: AcessoDoAdmin,
  registro: { acao: string; entidade: string; entidadeId: string | null; motivo: string | null },
): Promise<void> {
  await transacao.execute(sql`
    INSERT INTO auditoria (restaurante_id, autor_tipo, autor_id, acao, entidade, entidade_id, motivo)
    VALUES (app.restaurante_atual(), 'administrador', ${acesso.administradorId}, ${registro.acao},
            ${registro.entidade}, ${registro.entidadeId}, ${registro.motivo})`);
}

async function donoDoRestaurante(transacao: Transacao, acesso: AcessoDoAdmin) {
  const { rows } = await transacao.execute<{ nome: string; email: string }>(
    sql`SELECT nome, email FROM app.admin_dono_do_restaurante(${acesso.hashSessao})`,
  );
  return rows[0] ?? null;
}

async function iniciarNoContexto(
  transacao: Transacao,
  acesso: AcessoDoAdmin,
  novo: NovoAcessoDeSuporte,
): Promise<InicioDoSuporte> {
  const restaurante = await transacao.execute<{ nome: string }>(
    sql`SELECT nome FROM restaurantes WHERE id = app.restaurante_atual() FOR UPDATE`,
  );
  const ativo = await acessoAtivo(transacao, acesso, novo.iniciadoEm);
  if (ativo !== null) {
    return { tipo: 'ja-ativo', acesso: ativo };
  }
  const { rows } = await transacao.execute<LinhaDoAcesso>(sql`
    INSERT INTO acessos_suporte (restaurante_id, administrador_id, motivo, iniciado_em, expira_em)
    VALUES (app.restaurante_atual(), ${acesso.administradorId}, ${novo.motivo},
            ${iso(novo.iniciadoEm)}::timestamptz, ${iso(novo.expiraEm)}::timestamptz)
    RETURNING ${COLUNAS}`);
  const [criado] = rows;
  if (criado === undefined) {
    throw new ErroEstadoInconsistente(
      CODIGOS.PLATAFORMA_SUPORTE_SEM_ACESSO,
      'O acesso de suporte não voltou do INSERT',
      { modulo: 'plataforma', casoDeUso: 'IniciarSuporte', entidade: 'acesso_suporte' },
    );
  }
  await auditar(transacao, acesso, {
    acao: 'suporte.iniciar',
    entidade: 'acesso_suporte',
    entidadeId: criado.id,
    motivo: novo.motivo,
  });
  return {
    tipo: 'iniciado',
    acesso: paraAcesso(criado),
    restaurante: restaurante.rows[0]?.nome ?? '',
    dono: await donoDoRestaurante(transacao, acesso),
  };
}

async function lerNoContexto(
  transacao: Transacao,
  acesso: AcessoDoAdmin,
  agora: Date,
): Promise<LeituraDeSuporte | null> {
  const ativo = await acessoAtivo(transacao, acesso, agora);
  if (ativo === null) {
    return null;
  }
  await auditar(transacao, acesso, {
    acao: 'suporte.consultar',
    entidade: 'acesso_suporte',
    entidadeId: ativo.id,
    motivo: null,
  });
  const pedidos = await transacao.execute<{
    numero: number;
    mesa: number | null;
    situacao: string;
    total_centavos: number;
    criado_em: string;
  }>(sql`
    SELECT p.numero, m.numero AS mesa, p.situacao, p.total_centavos, p.criado_em
      FROM pedidos p LEFT JOIN mesas m ON m.id = p.mesa_id
     ORDER BY p.criado_em DESC LIMIT ${LINHAS_DO_SUPORTE}`);
  const chamados = await transacao.execute<{ total: number }>(sql`
    SELECT count(*)::integer AS total FROM chamados WHERE situacao IN ('aguardando', 'em_atendimento')`);
  const midias = await transacao.execute<{
    prato: string | null;
    finalidade: string;
    tipo: string;
    motivo_falha: string | null;
    atualizado_em: string;
  }>(sql`
    SELECT pr.nome AS prato, md.finalidade, md.tipo, md.motivo_falha, md.atualizado_em
      FROM midias md LEFT JOIN pratos pr ON pr.id = md.prato_id
     WHERE md.situacao = 'falhou' AND md.descartada_em IS NULL
     ORDER BY md.atualizado_em DESC LIMIT ${LINHAS_DO_SUPORTE}`);
  return {
    acesso: ativo,
    dono: await donoDoRestaurante(transacao, acesso),
    pedidos: pedidos.rows.map((linha) => ({
      numero: linha.numero,
      mesa: linha.mesa,
      situacao: linha.situacao,
      totalCentavos: linha.total_centavos,
      criadoEm: new Date(linha.criado_em),
    })),
    chamadosAbertos: chamados.rows[0]?.total ?? 0,
    midiasComFalha: midias.rows.map((linha) => ({
      prato: linha.prato,
      finalidade: linha.finalidade,
      tipo: linha.tipo,
      motivo: linha.motivo_falha,
      atualizadaEm: new Date(linha.atualizado_em),
    })),
  };
}

async function revelarNoContexto(
  transacao: Transacao,
  acesso: AcessoDoAdmin,
  agora: Date,
): Promise<string | null> {
  const ativo = await acessoAtivo(transacao, acesso, agora);
  const dono = ativo === null ? null : await donoDoRestaurante(transacao, acesso);
  if (ativo === null || dono === null) {
    return null;
  }
  await auditar(transacao, acesso, {
    acao: 'suporte.revelar_email_do_dono',
    entidade: 'acesso_suporte',
    entidadeId: ativo.id,
    motivo: null,
  });
  return dono.email;
}

export function criarRepositorioDeSuporte(banco: AcessoAoBanco): RepositorioDeSuporte {
  return {
    iniciar: (acesso, restauranteId, novo) =>
      banco.comRestaurante(restauranteId, (transacao) => iniciarNoContexto(transacao, acesso, novo)),
    encerrar: (acesso, restauranteId, agora) =>
      banco.comRestaurante(restauranteId, async (transacao) => {
        const { rows } = await transacao.execute<{ id: string }>(sql`
          UPDATE acessos_suporte SET encerrado_em = ${iso(agora)}::timestamptz
           WHERE administrador_id = ${acesso.administradorId} AND encerrado_em IS NULL
             AND expira_em > ${iso(agora)}::timestamptz
          RETURNING id`);
        for (const linha of rows) {
          await auditar(transacao, acesso, {
            acao: 'suporte.encerrar',
            entidade: 'acesso_suporte',
            entidadeId: linha.id,
            motivo: null,
          });
        }
        return rows.length > 0;
      }),
    ler: (acesso, restauranteId, agora) =>
      banco.comRestaurante(restauranteId, (transacao) => lerNoContexto(transacao, acesso, agora)),
    revelarEmailDoDono: (acesso, restauranteId, agora) =>
      banco.comRestaurante(restauranteId, (transacao) => revelarNoContexto(transacao, acesso, agora)),
    listarDoRestaurante: (restauranteId) =>
      banco.comRestaurante(restauranteId, async (transacao) => {
        const { rows } = await transacao.execute<LinhaDoAcesso>(
          sql`SELECT ${COLUNAS} FROM acessos_suporte ORDER BY iniciado_em DESC LIMIT 50`,
        );
        return rows.map(paraAcesso);
      }),
  };
}
