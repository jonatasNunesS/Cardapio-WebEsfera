import { pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { idUuidV7, momento, restauranteId } from './comum.ts';

export const codigosPareamentoTv = pgTable(
  'codigos_pareamento_tv',
  {
    restauranteId: restauranteId(),
    id: idUuidV7(),
    hashCodigo: text('hash_codigo').notNull(),
    nome: text('nome').notNull(),
    criadoPor: uuid('criado_por').notNull(),
    criadoEm: momento('criado_em').notNull(),
    expiraEm: momento('expira_em').notNull(),
    usadoEm: momento('usado_em'),
  },
  (tabela) => [primaryKey({ columns: [tabela.restauranteId, tabela.id] })],
);

export const sessoesTv = pgTable(
  'sessoes_tv',
  {
    restauranteId: restauranteId(),
    id: idUuidV7(),
    hashId: text('hash_id').notNull(),
    nome: text('nome').notNull(),
    pareadaPor: uuid('pareada_por').notNull(),
    criadaEm: momento('criada_em').notNull(),
    ultimoUsoEm: momento('ultimo_uso_em').notNull(),
    expiraEm: momento('expira_em').notNull(),
    revogadaEm: momento('revogada_em'),
  },
  (tabela) => [primaryKey({ columns: [tabela.restauranteId, tabela.id] })],
);
