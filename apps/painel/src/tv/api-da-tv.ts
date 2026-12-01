import { ROTAS_DAS_TELAS_TV as ROTAS, type RespostaFilaDaTv } from '@cardapio/contratos';
import type { RespostaDaApi } from '@cardapio/contratos/cliente';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api.ts';

export const CHAVE_DA_FILA_DA_TV = ['fila-da-tv'] as const;

export function useFilaDaTv() {
  return useQuery<RespostaDaApi<RespostaFilaDaTv>>({
    queryKey: CHAVE_DA_FILA_DA_TV,
    queryFn: () => api.pedir<RespostaFilaDaTv>('GET', ROTAS.fila),
  });
}
