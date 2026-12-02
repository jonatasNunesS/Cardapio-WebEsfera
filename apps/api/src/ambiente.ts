import {
  camposDoArmazenamento,
  camposDoMercadoPago,
  camposDoPush,
  esquemaAmbienteBase,
  exigirMercadoPagoReal,
  pushCompletoOuAusente,
} from '@cardapio/config';
import { z } from 'zod';

const vazioComoAusente = (valor: unknown) => (valor === '' ? undefined : valor);

export const esquemaAmbienteApi = esquemaAmbienteBase
  .extend({
    PORTA_API: z.coerce.number().int().min(1).max(65535),
    URL_BANCO_API: z.url(),
    URL_REDIS: z.url(),
    DOMINIO_CARDAPIO: z.string().min(1),
    DOMINIO_PAINEL: z.string().min(1),
    DOMINIO_ADMIN: z.string().min(1),
    URL_PAINEL: z.url(),
    CHAVE_CIFRA_TOTP: z.base64().length(44),
    CHAVE_SESSAO_MESA: z.string().min(32),
    PROXIES_CONFIAVEIS: z.string().optional(),
    URL_SENTRY_DO_ADMIN: z.url().optional(),
    CAIXA_DE_EMAIL_LOCAL: z.preprocess(vazioComoAusente, z.string().optional()),
    EMAIL_REMETENTE: z.preprocess(vazioComoAusente, z.string().min(3).optional()),
    RESEND_CHAVE_API: z.preprocess(vazioComoAusente, z.string().min(8).optional()),
    ...camposDoArmazenamento,
    ...camposDoMercadoPago,
    ...camposDoPush,
    MP_WEBHOOK_SECRET: z.string().min(16),
    MP_WEBHOOK_SECRET_ANTERIOR: z.preprocess(vazioComoAusente, z.string().min(16).optional()),
    MP_TOLERANCIA_DO_AVISO_MIN: z.coerce.number().int().min(1).max(60).default(10),
  })
  .refine((ambiente) => ambiente.APP_ENV === 'local' || ambiente.EMAIL_REMETENTE !== undefined, {
    path: ['EMAIL_REMETENTE'],
    message: 'Fora do ambiente local, defina o remetente do Resend',
  })
  .refine((ambiente) => ambiente.APP_ENV === 'local' || ambiente.RESEND_CHAVE_API !== undefined, {
    path: ['RESEND_CHAVE_API'],
    message: 'Fora do ambiente local, defina a chave do Resend pelo cofre de segredos',
  })
  .refine((ambiente) => ambiente.CAIXA_DE_EMAIL_LOCAL === undefined || ambiente.APP_ENV === 'local', {
    path: ['CAIXA_DE_EMAIL_LOCAL'],
    message: 'Só no ambiente local',
  })
  .refine(pushCompletoOuAusente, {
    path: ['VAPID_CHAVE_PUBLICA'],
    message: 'Defina as três variáveis VAPID juntas, ou nenhuma',
  })
  .refine(exigirMercadoPagoReal, {
    path: ['URL_MERCADO_PAGO'],
    message: 'Fora do ambiente local, só a API real',
  });

export type AmbienteApi = z.output<typeof esquemaAmbienteApi>;
