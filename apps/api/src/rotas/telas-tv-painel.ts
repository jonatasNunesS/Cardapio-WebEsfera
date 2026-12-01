import {
  gerarCodigoDeTv,
  listarTelasDeTv,
  revogarTelaDeTv,
  type DependenciasDasTelasTv,
} from '@cardapio/aplicacao';
import {
  esquemaIdDoItem,
  esquemaNovoCodigoDeTv,
  ROTAS_DAS_TELAS_TV as ROTAS,
  type CodigoDeTvGeradoApi,
  type RespostaTelasTv,
} from '@cardapio/contratos';
import type { FastifyInstance } from 'fastify';
import { enviarFalhaDeNegocio } from '../http/problema.ts';
import type { DependenciasDeIdentidade } from '../identidade/dependencias.ts';
import { STATUS_DAS_FALHAS } from '../identidade/falhas.ts';
import { acessoDa, exigirSessao, protegerCsrf } from '../identidade/sessao.ts';

export function registrarTelasTvNoPainel(
  painel: FastifyInstance,
  identidade: DependenciasDeIdentidade,
  dependencias: DependenciasDasTelasTv,
): void {
  const comSessao = exigirSessao(identidade, 'painel', ['completa']);
  const escrita = { onRequest: protegerCsrf(painel), preHandler: comSessao };

  painel.get(ROTAS.telas, { preHandler: comSessao }, async (requisicao, resposta) => {
    const acesso = acessoDa(requisicao, resposta);
    if (acesso === null) {
      return resposta;
    }
    const resultado = await listarTelasDeTv(dependencias, acesso);
    if (!resultado.ok) {
      return enviarFalhaDeNegocio(requisicao, resposta, resultado.erro, STATUS_DAS_FALHAS);
    }
    const corpo: RespostaTelasTv = {
      telas: resultado.valor.map((tela) => ({
        id: tela.id,
        nome: tela.nome,
        criadaEm: tela.criadaEm.toISOString(),
        ultimoUsoEm: tela.ultimoUsoEm.toISOString(),
      })),
    };
    return resposta.header('cache-control', 'no-store').send(corpo);
  });

  painel.post(ROTAS.codigo, escrita, async (requisicao, resposta) => {
    const acesso = acessoDa(requisicao, resposta);
    if (acesso === null) {
      return resposta;
    }
    const { nome } = esquemaNovoCodigoDeTv.parse(requisicao.body);
    const resultado = await gerarCodigoDeTv(dependencias, acesso, nome);
    if (!resultado.ok) {
      return enviarFalhaDeNegocio(requisicao, resposta, resultado.erro, STATUS_DAS_FALHAS);
    }
    const corpo: CodigoDeTvGeradoApi = {
      codigo: resultado.valor.codigo,
      expiraEm: resultado.valor.expiraEm.toISOString(),
    };
    return resposta.code(201).header('cache-control', 'no-store').send(corpo);
  });

  painel.post(ROTAS.revogacao, escrita, async (requisicao, resposta) => {
    const acesso = acessoDa(requisicao, resposta);
    if (acesso === null) {
      return resposta;
    }
    const resultado = await revogarTelaDeTv(
      dependencias,
      acesso,
      esquemaIdDoItem.parse(requisicao.params).id,
    );
    return resultado.ok
      ? resposta.code(204).send()
      : enviarFalhaDeNegocio(requisicao, resposta, resultado.erro, STATUS_DAS_FALHAS);
  });
}
