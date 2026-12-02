import { z } from 'zod';

export const ROTAS_DAS_TELAS_TV = {
  telas: '/api/v1/fila/telas-tv',
  codigo: '/api/v1/fila/telas-tv/codigo',
  revogacao: '/api/v1/fila/telas-tv/:id/revogacao',
  pareamento: '/api/v1/tv/pareamento',
  fila: '/api/v1/tv/fila',
  tempoReal: '/api/v1/tv/tempo-real',
} as const;

export const esquemaNovoCodigoDeTv = z.strictObject({ nome: z.string().max(200) });

export const esquemaPareamentoDeTv = z.strictObject({ codigo: z.string().max(40) });

export const esquemaCodigoDeTvGerado = z.strictObject({
  codigo: z.string(),
  expiraEm: z.iso.datetime(),
});

export const esquemaTelaTv = z.strictObject({
  id: z.uuid(),
  nome: z.string(),
  criadaEm: z.iso.datetime(),
  ultimoUsoEm: z.iso.datetime(),
});

export const esquemaRespostaTelasTv = z.strictObject({ telas: z.array(esquemaTelaTv) });

const esquemaItemNaTv = z.strictObject({
  nome: z.string(),
  quantidade: z.number().int().positive(),
  observacao: z.string(),
});

const esquemaPedidoNaTv = z.strictObject({
  id: z.uuid(),
  numero: z.number().int().positive(),
  mesaNumero: z.number().int().positive(),
  situacao: z.enum(['enviado', 'em_preparo', 'pronto', 'entregue', 'cancelado']),
  criadoEm: z.iso.datetime(),
  itens: z.array(esquemaItemNaTv),
});

const esquemaChamadoNaTv = z.strictObject({
  id: z.uuid(),
  tipo: z.enum(['garcom', 'conta']),
  mesaNumero: z.number().int().positive(),
  situacao: z.enum(['aguardando', 'em_atendimento', 'concluido', 'cancelado']),
  criadoEm: z.iso.datetime(),
});

export const esquemaRespostaFilaDaTv = z.strictObject({
  pedidos: z.array(esquemaPedidoNaTv),
  chamados: z.array(esquemaChamadoNaTv),
});

export type CodigoDeTvGeradoApi = z.infer<typeof esquemaCodigoDeTvGerado>;
export type TelaTvApi = z.infer<typeof esquemaTelaTv>;
export type RespostaTelasTv = z.infer<typeof esquemaRespostaTelasTv>;
export type RespostaFilaDaTv = z.infer<typeof esquemaRespostaFilaDaTv>;
export type PedidoNaTvApi = RespostaFilaDaTv['pedidos'][number];
export type ChamadoNaTvApi = RespostaFilaDaTv['chamados'][number];
