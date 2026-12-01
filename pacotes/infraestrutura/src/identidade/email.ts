import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { EnviadorDeEmail, MensagemDeEmail } from '@cardapio/aplicacao';

export interface EnviadorDeEmailDeTeste extends EnviadorDeEmail {
  readonly enviados: readonly MensagemDeEmail[];
}

export function criarEnviadorDeEmailDeTeste(): EnviadorDeEmailDeTeste {
  const enviados: MensagemDeEmail[] = [];
  return {
    enviados,
    enviar(mensagem) {
      enviados.push(mensagem);
      return Promise.resolve();
    },
  };
}

export function criarEnviadorDeEmailNoConsole(
  escrever: (texto: string) => void = (texto) => process.stdout.write(texto),
): EnviadorDeEmail {
  return {
    enviar(mensagem) {
      escrever(
        `\n[e-mail local] Para: ${mensagem.para}\nAssunto: ${mensagem.assunto}\n\n${mensagem.texto}\n\n`,
      );
      return Promise.resolve();
    },
  };
}

// Só no ambiente local: guarda cada e-mail como JSON numa pasta, para testes e para o teste manual.
export function criarEnviadorDeEmailEmPasta(pasta: string, seguinte: EnviadorDeEmail): EnviadorDeEmail {
  mkdirSync(pasta, { recursive: true });
  return {
    async enviar(mensagem) {
      const nome = `${String(Date.now())}-${randomBytes(4).toString('hex')}.json`;
      writeFileSync(path.join(pasta, nome), JSON.stringify(mensagem));
      await seguinte.enviar(mensagem);
    },
  };
}
