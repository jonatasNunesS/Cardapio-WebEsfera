import { z } from 'zod';

export const ROTAS_DO_PUSH = {
  chavePublica: '/api/v1/push/chave-publica',
  assinaturas: '/api/v1/push/assinaturas',
  remocao: '/api/v1/push/assinaturas/remocao',
} as const;

const esquemaEndpointDoPush = z
  .url()
  .max(2048)
  .refine((valor) => valor.startsWith('https://'), 'O endpoint do push precisa ser HTTPS');

export const esquemaAssinaturaPush = z.object({
  endpoint: esquemaEndpointDoPush,
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

export const esquemaRemocaoDoPush = z.strictObject({ endpoint: esquemaEndpointDoPush });

export const esquemaChavePublicaDoPush = z.strictObject({ chavePublica: z.string().nullable() });

export type RespostaChavePublicaDoPush = z.infer<typeof esquemaChavePublicaDoPush>;
