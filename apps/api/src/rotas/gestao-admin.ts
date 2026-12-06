import {
  encerrarSuporte,
  iniciarSuporte,
  lerSuporte,
  listarAcessosDeSuporte,
  listarCobrancas,
  listarJobsComFalha,
  reprocessarJob,
  revelarEmailDoDono,
  trocarSlug,
  verRestaurante,
  type AcessoDeSuporte,
  type AcessoDoAdmin,
  type DependenciasDaGestao,
  type DetalheExibido,
  type ErroDeNegocio,
  type LeituraDeSuporte,
  type Resultado,
} from '@cardapio/aplicacao';
import {
  esquemaJobDoAdmin,
  esquemaMotivoDoAdmin,
  esquemaSlugDoAdmin,
  esquemaTrocaDeSlug,
  ROTAS_DA_GESTAO as ROTAS,
  ROTAS_DO_SUPORTE_NO_PAINEL,
  type AcessoDeSuporteApi,
  type RespostaAcessosDeSuporte,
  type RespostaCobrancasDaPlataforma,
  type RespostaDetalheDoRestaurante,
  type RespostaJobsComFalha,
  type RespostaLeituraDeSuporte,
} from '@cardapio/contratos';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { enviarFalhaDeNegocio } from '../http/problema.ts';
import type { DependenciasDeIdentidade } from '../identidade/dependencias.ts';
import { STATUS_DAS_FALHAS } from '../identidade/falhas.ts';
import { acessoDa, exigirSessao, protegerCsrf, sessaoDa } from '../identidade/sessao.ts';

const acessoDoAdmin = (requisicao: FastifyRequest): AcessoDoAdmin => ({
  administradorId: sessaoDa(requisicao).titularId,
  hashSessao: sessaoDa(requisicao).hashId,
});
const slugDa = (requisicao: FastifyRequest) => esquemaSlugDoAdmin.parse(requisicao.params).slug;
const data = (valor: Date | null) => (valor === null ? null : valor.toISOString());
const motivoDo = (requisicao: FastifyRequest) => esquemaMotivoDoAdmin.parse(requisicao.body).motivo;

function responder<T>(
  requisicao: FastifyRequest,
  resposta: FastifyReply,
  resultado: Resultado<T, ErroDeNegocio>,
  enviar: (valor: T) => unknown,
) {
  resposta.header('cache-control', 'private, no-store');
  return resultado.ok
    ? enviar(resultado.valor)
    : enviarFalhaDeNegocio(requisicao, resposta, resultado.erro, STATUS_DAS_FALHAS);
}

function paraAcessoDeSuporte(acesso: AcessoDeSuporte): AcessoDeSuporteApi {
  return {
    motivo: acesso.motivo,
    iniciadoEm: acesso.iniciadoEm.toISOString(),
    expiraEm: acesso.expiraEm.toISOString(),
    encerradoEm: data(acesso.encerradoEm),
  };
}

function paraDetalhe(detalhe: DetalheExibido): RespostaDetalheDoRestaurante {
  return {
    nome: detalhe.nome,
    slug: detalhe.slug,
    situacao: detalhe.situacaoExibida,
    diasDeTeste: detalhe.diasDeTeste,
    criadoEm: detalhe.criadoEm.toISOString(),
    uso: detalhe.uso,
    slugsAnteriores: detalhe.slugsAnteriores.map((item) => ({
      ...item,
      criadoEm: item.criadoEm.toISOString(),
    })),
    suporteAte: data(detalhe.suporteAte),
    auditoria: detalhe.auditoria.map((item) => ({ ...item, criadoEm: item.criadoEm.toISOString() })),
  };
}

function paraLeitura(leitura: LeituraDeSuporte): RespostaLeituraDeSuporte {
  return {
    acesso: paraAcessoDeSuporte(leitura.acesso),
    dono: leitura.dono,
    pedidos: leitura.pedidos.map((pedido) => ({ ...pedido, criadoEm: pedido.criadoEm.toISOString() })),
    chamadosAbertos: leitura.chamadosAbertos,
    midiasComFalha: leitura.midiasComFalha.map((midia) => ({
      ...midia,
      atualizadaEm: midia.atualizadaEm.toISOString(),
    })),
  };
}

function registrarLeituras(
  admin: FastifyInstance,
  dependencias: DependenciasDaGestao,
  leitura: object,
): void {
  admin.get(ROTAS.restaurante, leitura, async (requisicao, resposta) =>
    responder(
      requisicao,
      resposta,
      await verRestaurante(dependencias, acessoDoAdmin(requisicao), slugDa(requisicao)),
      (detalhe) => resposta.send(paraDetalhe(detalhe)),
    ),
  );
  admin.get(ROTAS.cobrancas, leitura, async (requisicao, resposta) => {
    const cobrancas = await listarCobrancas(dependencias, acessoDoAdmin(requisicao));
    const corpo: RespostaCobrancasDaPlataforma = {
      cobrancas: cobrancas.map((item) => ({
        ...item,
        venceEm: item.venceEm.toISOString(),
        pagaEm: data(item.pagaEm),
      })),
    };
    return resposta.header('cache-control', 'private, no-store').send(corpo);
  });
  admin.get(ROTAS.falhas, leitura, async (_requisicao, resposta) => {
    const jobs = await listarJobsComFalha(dependencias);
    const corpo: RespostaJobsComFalha = {
      jobs: jobs.map((job) => ({ ...job, falhouEm: data(job.falhouEm) })),
    };
    return resposta.header('cache-control', 'private, no-store').send(corpo);
  });
}

function registrarSuporte(
  admin: FastifyInstance,
  dependencias: DependenciasDaGestao,
  opcoes: { readonly leitura: object; readonly escrita: object },
): void {
  const { leitura, escrita } = opcoes;
  admin.post(ROTAS.suporte, escrita, async (requisicao, resposta) =>
    responder(
      requisicao,
      resposta,
      await iniciarSuporte(dependencias, acessoDoAdmin(requisicao), {
        slug: slugDa(requisicao),
        motivo: motivoDo(requisicao),
      }),
      (acesso) => resposta.code(201).send(paraAcessoDeSuporte(acesso)),
    ),
  );
  admin.get(ROTAS.suporte, leitura, async (requisicao, resposta) =>
    responder(
      requisicao,
      resposta,
      await lerSuporte(dependencias, acessoDoAdmin(requisicao), slugDa(requisicao)),
      (leitura) => resposta.send(paraLeitura(leitura)),
    ),
  );
  admin.delete(ROTAS.suporte, escrita, async (requisicao, resposta) =>
    responder(
      requisicao,
      resposta,
      await encerrarSuporte(dependencias, acessoDoAdmin(requisicao), slugDa(requisicao)),
      () => resposta.code(204).send(),
    ),
  );
  admin.post(ROTAS.emailDoDono, escrita, async (requisicao, resposta) =>
    responder(
      requisicao,
      resposta,
      await revelarEmailDoDono(dependencias, acessoDoAdmin(requisicao), slugDa(requisicao)),
      (revelado) => resposta.send(revelado),
    ),
  );
}

function registrarEscritas(
  admin: FastifyInstance,
  dependencias: DependenciasDaGestao,
  escrita: object,
): void {
  admin.post(ROTAS.trocaDeSlug, escrita, async (requisicao, resposta) =>
    responder(
      requisicao,
      resposta,
      await trocarSlug(dependencias, acessoDoAdmin(requisicao), {
        ...esquemaTrocaDeSlug.parse(requisicao.body),
        slug: slugDa(requisicao),
      }),
      (trocado) => resposta.send(trocado),
    ),
  );
  admin.post(ROTAS.reprocessamento, escrita, async (requisicao, resposta) => {
    const job = esquemaJobDoAdmin.parse(requisicao.params);
    return responder(
      requisicao,
      resposta,
      await reprocessarJob(dependencias, acessoDoAdmin(requisicao), { ...job, motivo: motivoDo(requisicao) }),
      () => resposta.code(204).send(),
    );
  });
}

export function registrarGestaoNoAdmin(
  admin: FastifyInstance,
  identidade: DependenciasDeIdentidade,
  dependencias: DependenciasDaGestao,
): void {
  const comSessao = exigirSessao(identidade, 'admin', ['completa']);
  const leitura = { preHandler: comSessao };
  const escrita = { onRequest: protegerCsrf(admin), preHandler: comSessao };
  registrarLeituras(admin, dependencias, leitura);
  registrarEscritas(admin, dependencias, escrita);
  registrarSuporte(admin, dependencias, { leitura, escrita });
}

export function registrarSuporteNoPainel(
  painel: FastifyInstance,
  identidade: DependenciasDeIdentidade,
  dependencias: DependenciasDaGestao,
): void {
  const comSessao = exigirSessao(identidade, 'painel', ['completa']);
  painel.get(ROTAS_DO_SUPORTE_NO_PAINEL.acessos, { preHandler: comSessao }, async (requisicao, resposta) => {
    const acesso = acessoDa(requisicao, resposta);
    if (acesso === null) {
      return resposta;
    }
    return responder(requisicao, resposta, await listarAcessosDeSuporte(dependencias, acesso), (acessos) => {
      const corpo: RespostaAcessosDeSuporte = { acessos: acessos.map(paraAcessoDeSuporte) };
      return resposta.send(corpo);
    });
  });
}
