import {
  autenticadorTotp,
  carregarSenhasVazadas,
  criarCifraAesGcm,
  criarCofreArgon2,
  criarEnviadorDeEmailIndisponivel,
  criarEnviadorDeEmailEmPasta,
  criarEnviadorDeEmailNoConsole,
  criarEnviadorDeEmailResend,
  criarRegistroDeTentativas,
  criarRepositorioDeAdmins,
  criarRepositorioDeContas,
  criarRepositorioDeHorarios,
  criarRepositorioDePersonalizacao,
  criarRepositorioDeRestaurantes,
  criarRepositorioDeSessoes,
  geradorDeCodigosDeRecuperacao,
  geradorDeSegredos,
  lerChaveDeCifra,
  type AcessoAoBanco,
} from '@cardapio/infraestrutura';
import type { EnderecosDeMidia } from '@cardapio/aplicacao';
import type { Logger } from '@cardapio/observabilidade/node';
import { criarSinaisDeSeguranca } from '@cardapio/observabilidade/node';
import type { AmbienteApi } from '../ambiente.ts';
import type { DependenciasDeIdentidade } from '../identidade/dependencias.ts';

export const ROTULO_DO_TOTP = 'Admin';

function enviadorDeEmail(ambiente: AmbienteApi) {
  if (ambiente.APP_ENV !== 'local') {
    const { EMAIL_REMETENTE: remetente, RESEND_CHAVE_API: chaveApi } = ambiente;
    return remetente === undefined || chaveApi === undefined
      ? criarEnviadorDeEmailIndisponivel()
      : criarEnviadorDeEmailResend({ chaveApi, remetente });
  }
  const console = criarEnviadorDeEmailNoConsole();
  return ambiente.CAIXA_DE_EMAIL_LOCAL === undefined
    ? console
    : criarEnviadorDeEmailEmPasta(ambiente.CAIXA_DE_EMAIL_LOCAL, console);
}

export function comporIdentidade(
  ambiente: AmbienteApi,
  banco: AcessoAoBanco,
  logger: Logger,
  enderecos: EnderecosDeMidia,
): DependenciasDeIdentidade {
  return {
    contas: criarRepositorioDeContas(banco),
    sessoes: criarRepositorioDeSessoes(banco),
    tentativas: criarRegistroDeTentativas(banco),
    admins: criarRepositorioDeAdmins(banco),
    restaurantes: criarRepositorioDeRestaurantes(banco),
    personalizacoes: criarRepositorioDePersonalizacao(banco),
    enderecos,
    horarios: criarRepositorioDeHorarios(banco),
    cofre: criarCofreArgon2(),
    senhasVazadas: carregarSenhasVazadas(),
    segredos: geradorDeSegredos,
    totp: autenticadorTotp,
    cifra: criarCifraAesGcm(lerChaveDeCifra(ambiente.CHAVE_CIFRA_TOTP)),
    recuperacao: geradorDeCodigosDeRecuperacao,
    sinais: criarSinaisDeSeguranca(logger),
    email: enviadorDeEmail(ambiente),
    relogio: { agora: () => new Date() },
    urlDoPainel: ambiente.URL_PAINEL,
    rotuloDoTotp: ROTULO_DO_TOTP,
  };
}
