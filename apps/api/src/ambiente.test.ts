import { describe, expect, it } from 'vitest';
import { esquemaAmbienteApi } from './ambiente.ts';

const BASE = {
  NODE_ENV: 'production',
  APP_ENV: 'producao',
  PORTA_API: '3000',
  URL_BANCO_API: 'postgres://api:senha@banco:5432/cardapio',
  URL_REDIS: 'redis://redis:6379/0',
  DOMINIO_CARDAPIO: 'cardapio.exemplo.com.br',
  DOMINIO_PAINEL: 'painel.exemplo.com.br',
  DOMINIO_ADMIN: 'admin.exemplo.com.br',
  URL_PAINEL: 'https://painel.exemplo.com.br',
  CHAVE_CIFRA_TOTP: Buffer.alloc(32, 7).toString('base64'),
  CHAVE_SESSAO_MESA: 'x'.repeat(40),
  URL_ARMAZENAMENTO: 'https://s3.exemplo.com.br',
  REGIAO_ARMAZENAMENTO: 'sa-east-1',
  CHAVE_ARMAZENAMENTO: 'chave',
  SEGREDO_ARMAZENAMENTO: 'segredo-do-armazenamento',
  BUCKET_ORIGINAIS: 'originais',
  BUCKET_PUBLICO: 'publico',
  URL_PUBLICA_MIDIA: 'https://midia.exemplo.com.br',
  MP_ACCESS_TOKEN: 'APP_USR-token',
  MP_ID_DA_CONTA: '100200300',
  MP_WEBHOOK_SECRET: 'segredo-do-webhook-real',
};

const campos = (resultado: ReturnType<typeof esquemaAmbienteApi.safeParse>) =>
  resultado.success ? [] : resultado.error.issues.map((problema) => problema.path.join('.'));

describe('ambiente da API: e-mail', () => {
  it('fora do ambiente local exige o remetente e a chave do Resend', () => {
    expect(campos(esquemaAmbienteApi.safeParse(BASE))).toEqual(
      expect.arrayContaining(['EMAIL_REMETENTE', 'RESEND_CHAVE_API']),
    );
  });

  it('com remetente e chave, o ambiente fora do local é aceito', () => {
    const lido = esquemaAmbienteApi.safeParse({
      ...BASE,
      EMAIL_REMETENTE: 'Cardápio <nao-responda@exemplo.com.br>',
      RESEND_CHAVE_API: 're_chave_de_teste',
    });
    expect(campos(lido)).toEqual([]);
  });

  it('a caixa de e-mail local é recusada fora do ambiente local', () => {
    const lido = esquemaAmbienteApi.safeParse({
      ...BASE,
      EMAIL_REMETENTE: 'nao-responda@exemplo.com.br',
      RESEND_CHAVE_API: 're_chave_de_teste',
      CAIXA_DE_EMAIL_LOCAL: '/tmp/caixa',
    });
    expect(campos(lido)).toContain('CAIXA_DE_EMAIL_LOCAL');
  });

  it('variável vazia no .env conta como ausente', () => {
    const lido = esquemaAmbienteApi.safeParse({
      ...BASE,
      APP_ENV: 'local',
      CAIXA_DE_EMAIL_LOCAL: '',
      EMAIL_REMETENTE: '',
      RESEND_CHAVE_API: '',
    });
    expect(campos(lido)).toEqual([]);
    expect(lido.success && [lido.data.CAIXA_DE_EMAIL_LOCAL, lido.data.RESEND_CHAVE_API]).toEqual([
      undefined,
      undefined,
    ]);
  });
});
