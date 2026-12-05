import { z } from 'zod';
import { EVENTOS } from './eventos.ts';

export const NOMES_DAS_FILAS = ['pagamentos', 'midia', 'notificacoes', 'caixa-saida', 'rotinas'] as const;

export type NomeDaFila = (typeof NOMES_DAS_FILAS)[number];

const envelope = {
  idRastreio: z.uuid().optional(),
  restauranteId: z.uuid().optional(),
};

function vindoDoEvento<T extends 'MidiaEnviada' | 'MidiaDescartada' | 'MidiaSubstituida'>(tipo: T) {
  return z.strictObject({ ...envelope, eventoId: z.uuid(), tipo: z.literal(tipo), carga: EVENTOS[tipo] });
}

const esquemaEventoDoPush = z.discriminatedUnion('tipo', [
  z.strictObject({
    ...envelope,
    eventoId: z.uuid(),
    tipo: z.literal('ChamadoCriado'),
    carga: EVENTOS.ChamadoCriado,
  }),
  z.strictObject({
    ...envelope,
    eventoId: z.uuid(),
    tipo: z.literal('PedidoCriado'),
    carga: EVENTOS.PedidoCriado,
  }),
  z.strictObject({
    ...envelope,
    eventoId: z.uuid(),
    tipo: z.literal('PedidoCancelado'),
    carga: EVENTOS.PedidoCancelado,
  }),
]);

const esquemaEntregaDoPush = z.strictObject({
  ...envelope,
  assinaturaId: z.uuid(),
  mensagem: z.strictObject({
    tipo: z.enum(['ChamadoCriado', 'PedidoCriado', 'PedidoCancelado']),
    titulo: z.string().max(120),
    corpo: z.string().max(200),
    mesaId: z.uuid(),
    url: z.string().startsWith('/'),
  }),
});

export const JOBS = {
  'publicar-caixa-saida': { fila: 'caixa-saida', esquema: z.strictObject({ ...envelope }) },
  'expirar-sessoes-mesa': { fila: 'rotinas', esquema: z.strictObject({ ...envelope }) },
  'processar-midia': { fila: 'midia', esquema: vindoDoEvento('MidiaEnviada') },
  'descartar-midia': {
    fila: 'midia',
    esquema: z.discriminatedUnion('tipo', [
      vindoDoEvento('MidiaDescartada'),
      vindoDoEvento('MidiaSubstituida'),
    ]),
  },
  'apagar-original-midia': { fila: 'midia', esquema: z.strictObject({ ...envelope, midiaId: z.uuid() }) },
  'processar-evento-pagamento': {
    fila: 'pagamentos',
    esquema: z.strictObject({ ...envelope, eventoId: z.uuid() }),
  },
  'conciliar-assinatura': { fila: 'pagamentos', esquema: z.strictObject({ ...envelope }) },
  'conciliar-cobrancas': { fila: 'rotinas', esquema: z.strictObject({ ...envelope }) },
  'aplicar-inadimplencia': { fila: 'rotinas', esquema: z.strictObject({ ...envelope }) },
  'enviar-push': { fila: 'notificacoes', esquema: esquemaEventoDoPush },
  'entregar-push': { fila: 'notificacoes', esquema: esquemaEntregaDoPush },
} as const satisfies Record<string, { fila: NomeDaFila; esquema: z.ZodType }>;

export type NomeDoJob = keyof typeof JOBS;

export type DadosDoJob<N extends NomeDoJob> = z.infer<(typeof JOBS)[N]['esquema']>;

export const PADRAO_DO_ID_DO_JOB = /^[a-z0-9]+(?:[-_.][a-z0-9]+)*$/i;
