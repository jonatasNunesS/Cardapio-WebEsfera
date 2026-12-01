import {
  CODIGOS,
  ErroDependenciaExterna,
  type EnviadorDeEmail,
  type MensagemDeEmail,
} from '@cardapio/aplicacao';

export interface OpcoesDoResend {
  readonly chaveApi: string;
  readonly remetente: string;
  readonly tempoMaximoMs?: number;
}

type Buscar = typeof fetch;

export const URL_DO_RESEND = 'https://api.resend.com/emails';

// Envio e cabeçalho User-Agent obrigatório: https://resend.com/docs/api-reference/emails/send-email
export function requisicaoDoResend(opcoes: OpcoesDoResend, mensagem: MensagemDeEmail): RequestInit {
  return {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${opcoes.chaveApi}`,
      'Content-Type': 'application/json',
      'User-Agent': 'cardapio-webesfera/1.0',
    },
    body: JSON.stringify({
      from: opcoes.remetente,
      to: [mensagem.para],
      subject: mensagem.assunto,
      text: mensagem.texto,
    }),
    signal: AbortSignal.timeout(opcoes.tempoMaximoMs ?? 10_000),
  };
}

function falha(contexto: Record<string, unknown>, causa?: unknown): ErroDependenciaExterna {
  return new ErroDependenciaExterna(
    CODIGOS.EMAIL_ENVIAR_FALHOU,
    'O Resend não aceitou o e-mail',
    { modulo: 'identidade', casoDeUso: 'enviarEmail' },
    { provedor: 'resend', operacao: 'POST /emails', ...contexto },
    causa,
  );
}

export function criarEnviadorDeEmailResend(opcoes: OpcoesDoResend, buscar: Buscar = fetch): EnviadorDeEmail {
  return {
    async enviar(mensagem) {
      let resposta: Response;
      try {
        resposta = await buscar(URL_DO_RESEND, requisicaoDoResend(opcoes, mensagem));
      } catch (erro) {
        throw falha({}, erro);
      }
      if (!resposta.ok)
        throw falha({ status: resposta.status, corpo: (await resposta.text()).slice(0, 500) });
    },
  };
}
