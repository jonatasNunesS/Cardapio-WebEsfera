import { registrarAssinaturaPush, removerAssinaturaPush, type DependenciasDoPush } from '@cardapio/aplicacao';
import {
  esquemaAssinaturaPush,
  esquemaRemocaoDoPush,
  ROTAS_DO_PUSH as ROTAS,
  type RespostaChavePublicaDoPush,
} from '@cardapio/contratos';
import type { FastifyInstance } from 'fastify';
import { enviarFalhaDeNegocio } from '../http/problema.ts';
import type { DependenciasDeIdentidade } from '../identidade/dependencias.ts';
import { STATUS_DAS_FALHAS } from '../identidade/falhas.ts';
import { acessoDa, exigirSessao, protegerCsrf } from '../identidade/sessao.ts';

export type DependenciasDoPushNaApi = Pick<DependenciasDoPush, 'push' | 'relogio'> & {
  readonly chavePublica: string | null;
};

export function registrarPushNoPainel(
  painel: FastifyInstance,
  identidade: DependenciasDeIdentidade,
  dependencias: DependenciasDoPushNaApi,
): void {
  const comSessao = exigirSessao(identidade, 'painel', ['completa']);
  const escrita = { onRequest: protegerCsrf(painel), preHandler: comSessao };

  painel.get(ROTAS.chavePublica, { preHandler: comSessao }, (_requisicao, resposta) => {
    const corpo: RespostaChavePublicaDoPush = { chavePublica: dependencias.chavePublica };
    return resposta.send(corpo);
  });

  painel.post(ROTAS.assinaturas, escrita, async (requisicao, resposta) => {
    const acesso = acessoDa(requisicao, resposta);
    if (acesso === null) {
      return resposta;
    }
    const { endpoint, keys } = esquemaAssinaturaPush.parse(requisicao.body);
    const resultado = await registrarAssinaturaPush(dependencias, acesso, {
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
    });
    return resultado.ok
      ? resposta.code(204).send()
      : enviarFalhaDeNegocio(requisicao, resposta, resultado.erro, STATUS_DAS_FALHAS);
  });

  painel.post(ROTAS.remocao, escrita, async (requisicao, resposta) => {
    const acesso = acessoDa(requisicao, resposta);
    if (acesso === null) {
      return resposta;
    }
    const { endpoint } = esquemaRemocaoDoPush.parse(requisicao.body);
    const resultado = await removerAssinaturaPush(dependencias, acesso, endpoint);
    return resultado.ok
      ? resposta.code(204).send()
      : enviarFalhaDeNegocio(requisicao, resposta, resultado.erro, STATUS_DAS_FALHAS);
  });
}
