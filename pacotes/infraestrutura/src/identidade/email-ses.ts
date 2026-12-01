import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import {
  CODIGOS,
  ErroDependenciaExterna,
  type EnviadorDeEmail,
  type MensagemDeEmail,
} from '@cardapio/aplicacao';

export interface OpcoesDoSes {
  readonly regiao: string;
  readonly remetente: string;
}

export interface ClienteSes {
  send(comando: SendEmailCommand): Promise<unknown>;
}

// API v2 SendEmail com Content.Simple: https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html
export function comandoDoSes(remetente: string, mensagem: MensagemDeEmail): SendEmailCommand {
  return new SendEmailCommand({
    FromEmailAddress: remetente,
    Destination: { ToAddresses: [mensagem.para] },
    Content: {
      Simple: {
        Subject: { Data: mensagem.assunto, Charset: 'UTF-8' },
        Body: { Text: { Data: mensagem.texto, Charset: 'UTF-8' } },
      },
    },
  });
}

// Credenciais pela cadeia padrão do SDK (variáveis AWS_* ou papel da máquina), nunca no código.
export function criarEnviadorDeEmailSes(
  opcoes: OpcoesDoSes,
  cliente: ClienteSes = new SESv2Client({ region: opcoes.regiao }),
): EnviadorDeEmail {
  return {
    async enviar(mensagem) {
      try {
        await cliente.send(comandoDoSes(opcoes.remetente, mensagem));
      } catch (erro) {
        throw new ErroDependenciaExterna(
          CODIGOS.EMAIL_ENVIAR_FALHOU,
          'O Amazon SES não aceitou o e-mail',
          { modulo: 'identidade', casoDeUso: 'enviarEmail' },
          { provedor: 'amazon-ses', operacao: 'SendEmail' },
          erro,
        );
      }
    },
  };
}
