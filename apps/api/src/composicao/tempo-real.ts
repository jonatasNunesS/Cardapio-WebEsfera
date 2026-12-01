import { chavesVapidDo } from '@cardapio/config';
import type { GeradorDeSegredos, RegistroDeTentativas, RelatorDeErros } from '@cardapio/aplicacao';
import {
  criarAssinanteRedis,
  criarRepositorioDaEquipe,
  criarRepositorioDePush,
  criarRepositorioDeTelasTv,
  geradorDeCodigoDeTv,
  type AcessoAoBanco,
} from '@cardapio/infraestrutura';
import type { OpcoesDoTempoReal } from '../identidade/registrar.ts';

export function comporTempoReal(
  ambiente: {
    readonly URL_REDIS: string;
    readonly DOMINIO_CARDAPIO: string;
    readonly VAPID_CHAVE_PUBLICA?: string | undefined;
    readonly VAPID_CHAVE_PRIVADA?: string | undefined;
    readonly VAPID_ASSUNTO?: string | undefined;
  },
  banco: AcessoAoBanco,
  relator: RelatorDeErros,
  identidade: { readonly segredos: GeradorDeSegredos; readonly tentativas: RegistroDeTentativas },
): OpcoesDoTempoReal {
  const relogio = { agora: () => new Date() };
  return {
    equipe: { equipe: criarRepositorioDaEquipe(banco), relogio },
    telasTv: {
      telas: criarRepositorioDeTelasTv(banco),
      codigos: geradorDeCodigoDeTv,
      segredos: identidade.segredos,
      tentativas: identidade.tentativas,
      relogio,
    },
    push: {
      push: criarRepositorioDePush(banco),
      relogio,
      chavePublica: chavesVapidDo(ambiente)?.chavePublica ?? null,
    },
    assinante: criarAssinanteRedis(ambiente.URL_REDIS, relator),
    hostPublico: ambiente.DOMINIO_CARDAPIO,
  };
}
