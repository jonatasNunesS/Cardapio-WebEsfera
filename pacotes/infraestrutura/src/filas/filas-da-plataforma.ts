import type { FilasDaPlataforma, JobComFalha, SituacaoDoJob } from '@cardapio/aplicacao';
import type { Queue } from 'bullmq';

const FALHAS_POR_FILA = 50;

export interface OpcoesDasFilasDaPlataforma {
  readonly filas: readonly Queue[];
  readonly limpar: (texto: string) => string;
}

export function criarFilasDaPlataforma(opcoes: OpcoesDasFilasDaPlataforma): FilasDaPlataforma {
  const porNome = new Map(opcoes.filas.map((fila) => [fila.name, fila]));

  async function situacaoDo(nomeDaFila: string, id: string) {
    const job = await porNome.get(nomeDaFila)?.getJob(id);
    if (job === undefined) {
      return { situacao: 'nao-encontrado' as SituacaoDoJob, reprocessar: () => Promise.resolve() };
    }
    const situacao: SituacaoDoJob = (await job.getState()) === 'failed' ? 'com-falha' : 'nao-falhou';
    return { situacao, reprocessar: () => job.retry('failed') };
  }

  return {
    async listarFalhas() {
      const porFila = await Promise.all(
        opcoes.filas.map(async (fila) =>
          (await fila.getFailed(0, FALHAS_POR_FILA - 1)).map((job): JobComFalha => ({
            fila: fila.name,
            id: job.id ?? '',
            nome: job.name,
            tentativas: job.attemptsMade,
            falhouEm: job.finishedOn === undefined ? null : new Date(job.finishedOn),
            motivo: opcoes.limpar(job.failedReason),
          })),
        ),
      );
      return porFila.flat().sort((a, b) => (b.falhouEm?.getTime() ?? 0) - (a.falhouEm?.getTime() ?? 0));
    },
    async conferir(fila, id) {
      return (await situacaoDo(fila, id)).situacao;
    },
    async reprocessar(fila, id) {
      const { situacao, reprocessar } = await situacaoDo(fila, id);
      if (situacao === 'com-falha') {
        await reprocessar();
      }
      return situacao;
    },
  };
}
