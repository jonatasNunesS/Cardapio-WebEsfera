import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { criarEnviadorDeEmailDeTeste, criarEnviadorDeEmailEmPasta } from './email.ts';

describe('e-mail em pasta (ambiente local)', () => {
  it('guarda cada mensagem como JSON e repassa ao seguinte', async () => {
    const pasta = path.join(mkdtempSync(path.join(tmpdir(), 'caixa-')), 'nova');
    const seguinte = criarEnviadorDeEmailDeTeste();
    const mensagem = { para: 'dono@brasa.com.br', assunto: 'Convite', texto: 'link' };

    await criarEnviadorDeEmailEmPasta(pasta, seguinte).enviar(mensagem);

    const [arquivo] = readdirSync(pasta);
    expect(JSON.parse(readFileSync(path.join(pasta, arquivo ?? ''), 'utf8'))).toEqual(mensagem);
    expect(seguinte.enviados).toEqual([mensagem]);
  });
});
