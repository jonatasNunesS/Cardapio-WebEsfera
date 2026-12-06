import {
  rotaCom,
  ROTAS_DA_GESTAO,
  type RespostaCobrancasDaPlataforma,
  type RespostaDetalheDoRestaurante,
  type RespostaJobsComFalha,
  type RespostaLeituraDeSuporte,
} from '@cardapio/contratos';
import type { RespostaDaApi } from '@cardapio/contratos/cliente';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api.ts';

export const CHAVE_DA_PLATAFORMA = ['plataforma'] as const;
export const chaveDoDetalhe = (slug: string) => ['plataforma', 'detalhe', slug] as const;
export const chaveDoSuporte = (slug: string) => ['plataforma', 'suporte', slug] as const;
export const CHAVE_DAS_FALHAS = ['plataforma', 'falhas'] as const;

export function useDetalhe(slug: string) {
  return useQuery<RespostaDaApi<RespostaDetalheDoRestaurante>>({
    queryKey: chaveDoDetalhe(slug),
    queryFn: () => api.pedir('GET', rotaCom(ROTAS_DA_GESTAO.restaurante, { slug })),
  });
}

export function useLeituraDeSuporte(slug: string, ativo: boolean) {
  return useQuery<RespostaDaApi<RespostaLeituraDeSuporte>>({
    queryKey: chaveDoSuporte(slug),
    queryFn: () => api.pedir('GET', rotaCom(ROTAS_DA_GESTAO.suporte, { slug })),
    enabled: ativo,
  });
}

export function useCobrancas() {
  return useQuery<RespostaDaApi<RespostaCobrancasDaPlataforma>>({
    queryKey: ['plataforma', 'cobrancas'],
    queryFn: () => api.pedir('GET', ROTAS_DA_GESTAO.cobrancas),
  });
}

export function useFalhas() {
  return useQuery<RespostaDaApi<RespostaJobsComFalha>>({
    queryKey: CHAVE_DAS_FALHAS,
    queryFn: () => api.pedir('GET', ROTAS_DA_GESTAO.falhas),
  });
}

const HORARIO = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const DIA = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });

export const horario = (iso: string | null) => (iso === null ? '' : HORARIO.format(new Date(iso)));
export const dia = (iso: string | null) => (iso === null ? '' : DIA.format(new Date(iso)));

export const NOMES_DAS_ACOES: Readonly<Record<string, string>> = {
  'restaurante.criar': 'Restaurante criado',
  'restaurante.suspender': 'Suspenso',
  'restaurante.reativar': 'Reativado',
  'restaurante.trocar_slug': 'Endereço trocado',
  'convite.gerar': 'Convite enviado',
  'convite.copiar_link': 'Link do convite copiado',
  'suporte.iniciar': 'Suporte aberto',
  'suporte.consultar': 'Suporte consultou dados',
  'suporte.revelar_email_do_dono': 'E-mail do dono revelado',
  'suporte.encerrar': 'Suporte encerrado',
  consultar: 'Mesas consultadas',
};
