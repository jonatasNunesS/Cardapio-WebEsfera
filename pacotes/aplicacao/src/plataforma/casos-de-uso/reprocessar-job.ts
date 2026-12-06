import {
  CODIGOS,
  criarErroDeNegocio,
  Resultado,
  validarMotivoDoAdmin,
  type ErroDeNegocio,
} from '@cardapio/dominio';
import { ErroEstadoInconsistente } from '../../compartilhado/erros/erro-estado-inconsistente.ts';
import { SEM_PERMISSAO } from '../falhas.ts';
import type { DependenciasDaGestao } from '../gestao.ts';
import type { AcessoDoAdmin } from '../portas/repositorio-da-plataforma.ts';

const NAO_ENCONTRADO = criarErroDeNegocio(
  CODIGOS.PLATAFORMA_REPROCESSAR_NAO_ENCONTRADO,
  'Não encontramos este job. Ele pode ter sido limpo da fila.',
);
const NAO_FALHOU = criarErroDeNegocio(
  CODIGOS.PLATAFORMA_REPROCESSAR_NAO_FALHOU,
  'Este job não está com falha. Só jobs com falha voltam para a fila.',
);

export interface PedidoDeReprocessamento {
  readonly fila: string;
  readonly jobId: string;
  readonly motivo: string;
}

export async function reprocessarJob(
  dependencias: Pick<DependenciasDaGestao, 'gestao' | 'filas'>,
  acesso: AcessoDoAdmin,
  pedido: PedidoDeReprocessamento,
): Promise<Resultado<null, ErroDeNegocio>> {
  const motivo = validarMotivoDoAdmin(pedido.motivo);
  if (!motivo.ok) {
    return motivo;
  }
  const situacao = await dependencias.filas.conferir(pedido.fila, pedido.jobId);
  if (situacao !== 'com-falha') {
    return Resultado.falha(situacao === 'nao-encontrado' ? NAO_ENCONTRADO : NAO_FALHOU);
  }
  const auditado = await dependencias.gestao.auditarPlataforma(acesso, {
    acao: 'job.reprocessar',
    entidade: 'job',
    depois: { fila: pedido.fila, jobId: pedido.jobId },
    motivo: motivo.valor,
  });
  if (!auditado) {
    return Resultado.falha(SEM_PERMISSAO);
  }
  const reprocessado = await dependencias.filas.reprocessar(pedido.fila, pedido.jobId);
  if (reprocessado !== 'com-falha') {
    throw new ErroEstadoInconsistente(
      CODIGOS.PLATAFORMA_REPROCESSAR_RECUSADO,
      'A fila recusou o reprocessamento depois da auditoria gravada',
      {
        modulo: 'plataforma',
        casoDeUso: 'ReprocessarJob',
        entidade: 'job',
        dados: { fila: pedido.fila, jobId: pedido.jobId, situacao: reprocessado },
      },
    );
  }
  return Resultado.ok(null);
}
