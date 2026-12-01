import type { AssinaturaPush, RepositorioDePush } from '@cardapio/aplicacao';
import { sql } from 'drizzle-orm';
import type { AcessoAoBanco } from '../banco.ts';

interface LinhaDaAssinatura extends Record<string, unknown> {
  readonly id: string;
  readonly endpoint: string;
  readonly chave_p256dh: string;
  readonly chave_auth: string;
}

const paraAssinatura = (linha: LinhaDaAssinatura): AssinaturaPush => ({
  id: linha.id,
  endpoint: linha.endpoint,
  p256dh: linha.chave_p256dh,
  auth: linha.chave_auth,
});

export function criarRepositorioDePush(banco: AcessoAoBanco): RepositorioDePush {
  return {
    salvar: (acesso, usuarioId, assinatura, agora) =>
      banco.comRestaurante(acesso.restauranteId, async (transacao) => {
        await transacao.execute(sql`
          INSERT INTO assinaturas_push (restaurante_id, usuario_id, endpoint, chave_p256dh, chave_auth, criada_em)
          VALUES (app.restaurante_atual(), ${usuarioId}, ${assinatura.endpoint}, ${assinatura.p256dh},
                  ${assinatura.auth}, ${agora.toISOString()}::timestamptz)
          ON CONFLICT (restaurante_id, endpoint) DO UPDATE
            SET usuario_id = EXCLUDED.usuario_id, chave_p256dh = EXCLUDED.chave_p256dh,
                chave_auth = EXCLUDED.chave_auth`);
      }),
    remover: (acesso, endpoint) =>
      banco.comRestaurante(acesso.restauranteId, async (transacao) => {
        await transacao.execute(sql`DELETE FROM assinaturas_push WHERE endpoint = ${endpoint}`);
      }),
    destinos: (restauranteId, mesaId) =>
      banco.comRestaurante(restauranteId, async (transacao) => {
        const mesa = await transacao.execute<{ numero: number }>(
          sql`SELECT numero FROM mesas WHERE id = ${mesaId}`,
        );
        const { rows } = await transacao.execute<LinhaDaAssinatura>(sql`
          SELECT id, endpoint, chave_p256dh, chave_auth FROM assinaturas_push ORDER BY criada_em`);
        return { mesaNumero: mesa.rows[0]?.numero ?? null, assinaturas: rows.map(paraAssinatura) };
      }),
    assinatura: (restauranteId, assinaturaId) =>
      banco.comRestaurante(restauranteId, async (transacao) => {
        const { rows } = await transacao.execute<LinhaDaAssinatura>(sql`
          SELECT id, endpoint, chave_p256dh, chave_auth FROM assinaturas_push WHERE id = ${assinaturaId}`);
        const [linha] = rows;
        return linha === undefined ? null : paraAssinatura(linha);
      }),
    apagar: (restauranteId, assinaturaId) =>
      banco.comRestaurante(restauranteId, async (transacao) => {
        await transacao.execute(sql`DELETE FROM assinaturas_push WHERE id = ${assinaturaId}`);
      }),
    registrarEnvio: (restauranteId, assinaturaId, agora) =>
      banco.comRestaurante(restauranteId, async (transacao) => {
        await transacao.execute(sql`
          UPDATE assinaturas_push SET ultimo_envio_em = ${agora.toISOString()}::timestamptz
          WHERE id = ${assinaturaId}`);
      }),
  };
}
