import type { GeradorDeSegredos, RegistroDeTentativas, RelatorDeErros } from '@cardapio/aplicacao';
import {
  criarAssinanteRedis,
  criarRepositorioDaEquipe,
  criarRepositorioDeTelasTv,
  geradorDeCodigoDeTv,
  type AcessoAoBanco,
} from '@cardapio/infraestrutura';
import type { OpcoesDoTempoReal } from '../identidade/registrar.ts';

export function comporTempoReal(
  ambiente: { readonly URL_REDIS: string; readonly DOMINIO_CARDAPIO: string },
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
    assinante: criarAssinanteRedis(ambiente.URL_REDIS, relator),
    hostPublico: ambiente.DOMINIO_CARDAPIO,
  };
}
