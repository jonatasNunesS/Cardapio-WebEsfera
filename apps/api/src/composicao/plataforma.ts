import { criarRepositorioDaPlataforma, type AcessoAoBanco } from '@cardapio/infraestrutura';
import type { DependenciasDeIdentidade } from '../identidade/dependencias.ts';
import type { OpcoesDaPlataforma } from '../rotas/plataforma-admin.ts';

export function comporPlataforma(
  ambiente: { readonly URL_PAINEL: string; readonly URL_SENTRY_DO_ADMIN?: string | undefined },
  banco: AcessoAoBanco,
  identidade: DependenciasDeIdentidade,
): OpcoesDaPlataforma {
  return {
    dependencias: {
      plataforma: criarRepositorioDaPlataforma(banco),
      email: identidade.email,
      segredos: identidade.segredos,
      cofre: identidade.cofre,
      senhasVazadas: identidade.senhasVazadas,
      relogio: identidade.relogio,
      urlDoConvite: `${ambiente.URL_PAINEL}/convite`,
    },
    linkDoSentry: ambiente.URL_SENTRY_DO_ADMIN ?? null,
  };
}
