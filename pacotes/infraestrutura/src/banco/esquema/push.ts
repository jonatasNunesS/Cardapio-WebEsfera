import { pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { idUuidV7, momento, restauranteId } from './comum.ts';

export const assinaturasPush = pgTable(
  'assinaturas_push',
  {
    restauranteId: restauranteId(),
    id: idUuidV7(),
    usuarioId: uuid('usuario_id').notNull(),
    endpoint: text('endpoint').notNull(),
    chaveP256dh: text('chave_p256dh').notNull(),
    chaveAuth: text('chave_auth').notNull(),
    criadaEm: momento('criada_em').notNull(),
    ultimoEnvioEm: momento('ultimo_envio_em'),
  },
  (tabela) => [primaryKey({ columns: [tabela.restauranteId, tabela.id] })],
);
