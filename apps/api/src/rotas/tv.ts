import {
  CODIGOS,
  criarErroDeNegocio,
  INATIVIDADE_MAXIMA_DA_TELA_TV_MS,
  obterFilaDaTv,
  parearTv,
  validarSessaoDeTv,
  type AssinanteTempoReal,
  type DependenciasDasTelasTv,
  type FilaDaTv,
} from '@cardapio/aplicacao';
import {
  esquemaPareamentoDeTv,
  esquemaRespostaFilaDaTv,
  ROTAS_DAS_TELAS_TV as ROTAS,
  type RespostaFilaDaTv,
} from '@cardapio/contratos';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { COOKIES, OPCOES_DE_COOKIE } from '../http/cookies.ts';
import { abrirFluxoSse } from '../http/fluxo-sse.ts';
import { enviarFalhaDeNegocio } from '../http/problema.ts';
import { STATUS_DAS_FALHAS } from '../identidade/falhas.ts';
import { protegerCsrf } from '../identidade/sessao.ts';

const LIMITE_DO_PAREAMENTO = { max: 20, timeWindow: '1 minute' } as const;

const SEM_SESSAO_DE_TV = criarErroDeNegocio(
  CODIGOS.TV_SESSAO_VALIDAR_INVALIDA,
  'Esta TV foi desconectada. Pareie de novo.',
);

function gravarCookieDaTv(resposta: FastifyReply, token: string): void {
  resposta.setCookie(COOKIES.tv, token, {
    ...OPCOES_DE_COOKIE,
    maxAge: Math.floor(INATIVIDADE_MAXIMA_DA_TELA_TV_MS / 1000),
  });
}

// O contrato estrito da TV descarta qualquer campo a mais: docs/adr/0019-modo-tv-pwa-e-push.md
function paraResposta(fila: FilaDaTv): RespostaFilaDaTv {
  return esquemaRespostaFilaDaTv.parse({
    pedidos: fila.pedidos.map((pedido) => ({ ...pedido, criadoEm: pedido.criadoEm.toISOString() })),
    chamados: fila.chamados.map((chamado) => ({ ...chamado, criadoEm: chamado.criadoEm.toISOString() })),
  });
}

async function restauranteDaTv(
  dependencias: DependenciasDasTelasTv,
  requisicao: FastifyRequest,
  resposta: FastifyReply,
): Promise<string | null> {
  const token = requisicao.cookies[COOKIES.tv];
  const resultado = token === undefined || token === '' ? null : await validarSessaoDeTv(dependencias, token);
  if (resultado?.ok !== true) {
    resposta.clearCookie(COOKIES.tv, OPCOES_DE_COOKIE);
    enviarFalhaDeNegocio(requisicao, resposta, SEM_SESSAO_DE_TV, STATUS_DAS_FALHAS);
    return null;
  }
  if (token !== undefined) {
    gravarCookieDaTv(resposta, token);
  }
  return resultado.valor.restauranteId;
}

export function registrarTv(
  painel: FastifyInstance,
  dependencias: DependenciasDasTelasTv,
  assinante: AssinanteTempoReal,
): void {
  painel.post(
    ROTAS.pareamento,
    { onRequest: protegerCsrf(painel), config: { rateLimit: LIMITE_DO_PAREAMENTO } },
    async (requisicao, resposta) => {
      const { codigo } = esquemaPareamentoDeTv.parse(requisicao.body);
      const resultado = await parearTv(dependencias, { codigo, ip: requisicao.ip });
      if (!resultado.ok) {
        return enviarFalhaDeNegocio(requisicao, resposta, resultado.erro, STATUS_DAS_FALHAS);
      }
      gravarCookieDaTv(resposta, resultado.valor.token);
      return resposta.code(204).send();
    },
  );

  painel.get(ROTAS.fila, async (requisicao, resposta) => {
    const restauranteId = await restauranteDaTv(dependencias, requisicao, resposta);
    if (restauranteId === null) {
      return resposta;
    }
    const fila = await obterFilaDaTv(dependencias, restauranteId);
    return resposta.header('cache-control', 'no-store').send(paraResposta(fila));
  });

  painel.get(ROTAS.tempoReal, async (requisicao, resposta) => {
    const restauranteId = await restauranteDaTv(dependencias, requisicao, resposta);
    const token = requisicao.cookies[COOKIES.tv] ?? '';
    if (restauranteId === null) {
      return resposta;
    }
    await abrirFluxoSse(requisicao, resposta, {
      assinante,
      restauranteId,
      filtrar: () => ({}),
      continuaValido: async () => (await validarSessaoDeTv(dependencias, token)).ok,
    });
    return resposta;
  });
}
