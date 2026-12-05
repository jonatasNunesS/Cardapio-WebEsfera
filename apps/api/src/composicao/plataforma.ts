import {
  criarFila,
  criarFilasDaPlataforma,
  criarRepositorioDaGestao,
  criarRepositorioDaPlataforma,
  criarRepositorioDeSuporte,
  type AcessoAoBanco,
} from '@cardapio/infraestrutura';
import { limparValor } from '@cardapio/observabilidade';
import type { DependenciasDeIdentidade } from '../identidade/dependencias.ts';
import type { OpcoesDaPlataforma } from '../rotas/plataforma-admin.ts';

const limparTexto = (texto: string) => String(limparValor(texto));

export function comporPlataforma(
  ambiente: { readonly URL_PAINEL: string; readonly URL_SENTRY_DO_ADMIN?: string | undefined },
  banco: AcessoAoBanco,
  identidade: DependenciasDeIdentidade,
  filas: readonly ReturnType<typeof criarFila>[],
): OpcoesDaPlataforma {
  const plataforma = criarRepositorioDaPlataforma(banco);
  return {
    dependencias: {
      plataforma,
      email: identidade.email,
      segredos: identidade.segredos,
      cofre: identidade.cofre,
      senhasVazadas: identidade.senhasVazadas,
      relogio: identidade.relogio,
      urlDoConvite: `${ambiente.URL_PAINEL}/convite`,
    },
    gestao: {
      plataforma,
      gestao: criarRepositorioDaGestao(banco),
      suporte: criarRepositorioDeSuporte(banco),
      filas: criarFilasDaPlataforma({ filas, limpar: limparTexto }),
      email: identidade.email,
      relogio: identidade.relogio,
      urlDoPainel: ambiente.URL_PAINEL,
    },
    linkDoSentry: ambiente.URL_SENTRY_DO_ADMIN ?? null,
  };
}
