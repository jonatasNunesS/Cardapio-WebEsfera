import type { RelatorDeErros } from '@cardapio/aplicacao';
import { criarAssinanteRedis, criarRepositorioDaEquipe, type AcessoAoBanco } from '@cardapio/infraestrutura';
import type { OpcoesDoTempoReal } from '../identidade/registrar.ts';

export function comporTempoReal(
  ambiente: { readonly URL_REDIS: string; readonly DOMINIO_CARDAPIO: string },
  banco: AcessoAoBanco,
  relator: RelatorDeErros,
): OpcoesDoTempoReal {
  return {
    equipe: { equipe: criarRepositorioDaEquipe(banco), relogio: { agora: () => new Date() } },
    assinante: criarAssinanteRedis(ambiente.URL_REDIS, relator),
    hostPublico: ambiente.DOMINIO_CARDAPIO,
  };
}
