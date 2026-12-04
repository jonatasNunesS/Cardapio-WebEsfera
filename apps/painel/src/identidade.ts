import {
  rotaCom,
  ROTAS_DA_MIDIA_NO_PAINEL as ROTAS,
  type FinalidadeDaIdentidadeNaApi,
  type MidiaNoPainel,
} from '@cardapio/contratos';
import type { RespostaDaApi } from '@cardapio/contratos/cliente';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.ts';
import { enviarArquivo, type DesfechoComMidia } from './midia.ts';

const INTERVALO_ENQUANTO_PROCESSA_MS = 3000;

export const TIPOS_DE_IMAGEM_ACEITOS = 'image/jpeg,image/png,image/webp';

export function enviarImagemDaIdentidade(
  finalidade: FinalidadeDaIdentidadeNaApi,
  arquivo: File,
): Promise<DesfechoComMidia> {
  return enviarArquivo(rotaCom(ROTAS.enviosDaIdentidade, { finalidade }), arquivo);
}

function aguardando(resposta: RespostaDaApi<MidiaNoPainel> | undefined): boolean {
  const situacao = resposta?.ok === true ? resposta.dados.situacao : undefined;
  return situacao === 'enviando' || situacao === 'processando';
}

export function useImagemDaIdentidade(finalidade: FinalidadeDaIdentidadeNaApi, midiaId: string | null) {
  return useQuery<RespostaDaApi<MidiaNoPainel>>({
    queryKey: ['identidade', finalidade, midiaId],
    enabled: midiaId !== null,
    queryFn: () =>
      api.pedir<MidiaNoPainel>('GET', rotaCom(ROTAS.imagemDaIdentidade, { finalidade, id: midiaId ?? '' })),
    refetchInterval: (consulta) => (aguardando(consulta.state.data) ? INTERVALO_ENQUANTO_PROCESSA_MS : false),
  });
}
