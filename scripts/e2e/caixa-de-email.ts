import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { CAIXA_DE_EMAIL_E2E } from './playwright.config.ts';

export function linkDoConvitePara(email: string): string {
  const mensagens = readdirSync(CAIXA_DE_EMAIL_E2E)
    .sort()
    .map(
      (arquivo) =>
        JSON.parse(readFileSync(path.join(CAIXA_DE_EMAIL_E2E, arquivo), 'utf8')) as {
          para: string;
          texto: string;
        },
    )
    .filter((mensagem) => mensagem.para === email);
  return /(https?:\/\/\S+\/convite#token=\S+)/.exec(mensagens.at(-1)?.texto ?? '')?.[1] ?? '';
}
