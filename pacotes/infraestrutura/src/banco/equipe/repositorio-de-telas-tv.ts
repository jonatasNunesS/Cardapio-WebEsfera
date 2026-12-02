import type { AcessoAoRestaurante, FilaDaTv, RepositorioDeTelasTv, TelaTv } from '@cardapio/aplicacao';
import { sql } from 'drizzle-orm';
import type { AcessoAoBanco, Transacao } from '../banco.ts';
import { chamadosDaFila, pedidosDaFila } from './repositorio-da-equipe.ts';

interface LinhaDaTela extends Record<string, unknown> {
  readonly id: string;
  readonly nome: string;
  readonly criada_em: string;
  readonly ultimo_uso_em: string;
}

async function auditar(
  transacao: Transacao,
  acesso: AcessoAoRestaurante,
  acao: string,
  entidade: string,
  entidadeId: string,
) {
  await transacao.execute(sql`
    INSERT INTO auditoria (restaurante_id, autor_tipo, autor_id, acao, entidade, entidade_id)
    VALUES (app.restaurante_atual(), 'usuario', ${acesso.usuarioId ?? null}, ${acao}, ${entidade}, ${entidadeId})`);
}

async function filaSemDadosDoCliente(transacao: Transacao, agora: Date): Promise<FilaDaTv> {
  const pedidos = await pedidosDaFila(transacao, agora);
  const chamados = await chamadosDaFila(transacao, agora);
  return {
    pedidos: pedidos.map((pedido) => ({
      id: pedido.id,
      numero: pedido.numero,
      mesaNumero: pedido.mesaNumero,
      situacao: pedido.situacao,
      criadoEm: pedido.criadoEm,
      itens: pedido.itens.map((item) => ({
        nome: item.nome,
        quantidade: item.quantidade,
        observacao: item.observacao,
      })),
    })),
    chamados: chamados.map((chamado) => ({
      id: chamado.id,
      tipo: chamado.tipo,
      mesaNumero: chamado.mesaNumero,
      situacao: chamado.situacao,
      criadoEm: chamado.criadoEm,
    })),
  };
}

export function criarRepositorioDeTelasTv(banco: AcessoAoBanco): RepositorioDeTelasTv {
  return {
    criarCodigo: (acesso, codigo) =>
      banco.comRestaurante(acesso.restauranteId, async (transacao) => {
        const { rows } = await transacao.execute<{ id: string }>(sql`
          INSERT INTO codigos_pareamento_tv (restaurante_id, hash_codigo, nome, criado_por, criado_em, expira_em)
          VALUES (app.restaurante_atual(), ${codigo.hashCodigo}, ${codigo.nome}, ${codigo.criadoPor},
                  ${codigo.criadoEm.toISOString()}::timestamptz, ${codigo.expiraEm.toISOString()}::timestamptz)
          RETURNING id`);
        await auditar(transacao, acesso, 'tv.gerar_codigo', 'codigo_pareamento_tv', rows[0]?.id ?? '');
      }),
    parear: (hashCodigo, hashSessao, agora, expiraEm) =>
      banco.semRestaurante('parearTv', async (transacao) => {
        const { rows } = await transacao.execute<{ pareada: boolean }>(sql`
          SELECT app.parear_tv(${hashCodigo}, ${hashSessao}, ${agora.toISOString()}::timestamptz,
                               ${expiraEm.toISOString()}::timestamptz) AS pareada`);
        return rows[0]?.pareada === true;
      }),
    usarSessao: (hashSessao, agora, expiraEm) =>
      banco.semRestaurante('validarSessaoDeTv', async (transacao) => {
        const { rows } = await transacao.execute<{ restaurante_id: string | null }>(sql`
          SELECT app.usar_sessao_tv(${hashSessao}, ${agora.toISOString()}::timestamptz,
                                    ${expiraEm.toISOString()}::timestamptz) AS restaurante_id`);
        return rows[0]?.restaurante_id ?? null;
      }),
    listar: (acesso, agora) =>
      banco.comRestaurante(acesso.restauranteId, async (transacao) => {
        const { rows } = await transacao.execute<LinhaDaTela>(sql`
          SELECT id, nome, criada_em, ultimo_uso_em FROM sessoes_tv
          WHERE revogada_em IS NULL AND expira_em > ${agora.toISOString()}::timestamptz
          ORDER BY criada_em`);
        return rows.map((linha): TelaTv => ({
          id: linha.id,
          nome: linha.nome,
          criadaEm: new Date(linha.criada_em),
          ultimoUsoEm: new Date(linha.ultimo_uso_em),
        }));
      }),
    revogar: (acesso, telaId, agora) =>
      banco.comRestaurante(acesso.restauranteId, async (transacao) => {
        const { rows } = await transacao.execute<{ id: string }>(sql`
          UPDATE sessoes_tv SET revogada_em = ${agora.toISOString()}::timestamptz
          WHERE id = ${telaId} AND revogada_em IS NULL RETURNING id`);
        if (rows.length === 0) {
          return false;
        }
        await auditar(transacao, acesso, 'tv.revogar', 'sessao_tv', telaId);
        return true;
      }),
    fila: (restauranteId, agora) =>
      banco.comRestaurante(restauranteId, (transacao) => filaSemDadosDoCliente(transacao, agora)),
  };
}
