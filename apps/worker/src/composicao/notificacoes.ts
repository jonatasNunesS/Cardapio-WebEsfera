import { entregarPush, prepararPush, type DependenciasDoPush, type FilaDeJobs } from '@cardapio/aplicacao';
import { chavesVapidDo } from '@cardapio/config';
import { JOBS } from '@cardapio/contratos';
import {
  criarEnviadorWebPush,
  criarRepositorioDePush,
  type AcessoAoBanco,
  type Processador,
} from '@cardapio/infraestrutura';
import type { AmbienteWorker } from '../ambiente.ts';

export const ROTEAMENTO_DAS_NOTIFICACOES = {
  ChamadoCriado: ['enviar-push'],
  PedidoCriado: ['enviar-push'],
  PedidoCancelado: ['enviar-push'],
} as const;

export function dependenciasDoPush(
  ambiente: AmbienteWorker,
  banco: AcessoAoBanco,
  filas: FilaDeJobs,
): DependenciasDoPush {
  return {
    push: criarRepositorioDePush(banco),
    enviador: criarEnviadorWebPush(chavesVapidDo(ambiente)),
    filas,
    relogio: { agora: () => new Date() },
  };
}

export function processadoresDasNotificacoes(
  dependencias: DependenciasDoPush,
): Readonly<Record<string, Processador>> {
  return {
    'enviar-push': ({ dados }) => {
      const job = JOBS['enviar-push'].esquema.parse(dados);
      return prepararPush(dependencias, {
        eventoId: job.eventoId,
        restauranteId: job.restauranteId ?? '',
        evento: job,
      });
    },
    'entregar-push': ({ dados }) => {
      const job = JOBS['entregar-push'].esquema.parse(dados);
      return entregarPush(dependencias, {
        restauranteId: job.restauranteId ?? '',
        assinaturaId: job.assinaturaId,
        mensagem: job.mensagem,
      });
    },
  };
}
