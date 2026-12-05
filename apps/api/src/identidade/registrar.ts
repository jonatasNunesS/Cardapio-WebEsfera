import cookie from '@fastify/cookie';
import csrf from '@fastify/csrf-protection';
import rateLimit, { type RateLimitPluginOptions } from '@fastify/rate-limit';
import { CABECALHO_CSRF } from '@cardapio/contratos';
import type {
  AssinanteTempoReal,
  DependenciasDaEquipe,
  DependenciasDasTelasTv,
  DependenciasDoAtendimento,
  DependenciasDosPedidos,
  DependenciasDaAssinatura,
  DependenciasDoAviso,
  DependenciasDaMidia,
  DependenciasDaSessaoDeMesa,
  DependenciasDasMesas,
  DependenciasDoAdminDeMesas,
  DependenciasDoCardapio,
  DependenciasDoCardapioPublico,
} from '@cardapio/aplicacao';
import type { FastifyInstance } from 'fastify';
import { COOKIES, OPCOES_DE_COOKIE } from '../http/cookies.ts';
import { apenasNoHost } from './sessao.ts';
import { registrarRotasDoAdmin } from '../rotas/admin.ts';
import { registrarAvisoDePagamento } from '../rotas/aviso-de-pagamento.ts';
import { registrarCobrancaNoPainel } from '../rotas/cobranca-painel.ts';
import { registrarCardapioNoPainel } from '../rotas/cardapio-painel.ts';
import { registrarCardapioPublico } from '../rotas/cardapio-publico.ts';
import { registrarMesaPublica } from '../rotas/mesa-publica.ts';
import { registrarPedidosDaMesa } from '../rotas/pedidos-mesa.ts';
import { registrarAtendimentoDaMesa } from '../rotas/atendimento-mesa.ts';
import { registrarMesasNoAdmin } from '../rotas/mesas-admin.ts';
import { registrarGestaoNoAdmin, registrarSuporteNoPainel } from '../rotas/gestao-admin.ts';
import { registrarMesasNoPainel } from '../rotas/mesas-painel.ts';
import { registrarMidiaNoPainel } from '../rotas/midia-painel.ts';
import { registrarPainelDeFilas, type OpcoesDoPainelDeFilas } from '../rotas/filas.ts';
import { registrarRotasDoPainel } from '../rotas/painel.ts';
import { registrarFilaNoPainel } from '../rotas/fila-painel.ts';
import { registrarTelasTvNoPainel } from '../rotas/telas-tv-painel.ts';
import { registrarTv } from '../rotas/tv.ts';
import { registrarPushNoPainel, type DependenciasDoPushNaApi } from '../rotas/push-painel.ts';
import {
  registrarAceiteDoConvite,
  registrarPlataformaNoAdmin,
  type OpcoesDaPlataforma,
} from '../rotas/plataforma-admin.ts';
import { registrarTempoRealDaMesa } from '../rotas/tempo-real-mesa.ts';
import type { DependenciasDeIdentidade, HostsDosApps } from './dependencias.ts';

export interface OpcoesDeIdentidade {
  readonly dependencias: DependenciasDeIdentidade;
  readonly hosts: HostsDosApps;
  readonly armazenamentoDeLimites?: RateLimitPluginOptions['redis'];
  readonly painelDeFilas?: Pick<OpcoesDoPainelDeFilas, 'adaptadores' | 'aoFalhar'>;
  readonly cardapio?: OpcoesDoCardapio;
  readonly mesas?: OpcoesDasMesas;
  readonly cobranca?: OpcoesDaCobranca;
  readonly tempoReal?: OpcoesDoTempoReal;
  readonly plataforma?: OpcoesDaPlataforma;
}

export interface OpcoesDoTempoReal {
  readonly equipe: DependenciasDaEquipe;
  readonly telasTv: DependenciasDasTelasTv;
  readonly push: DependenciasDoPushNaApi;
  readonly assinante: AssinanteTempoReal;
  readonly hostPublico: string;
}

export interface OpcoesDaCobranca {
  readonly assinatura: DependenciasDaAssinatura;
  readonly aviso: DependenciasDoAviso;
}

export interface OpcoesDasMesas {
  readonly painel: DependenciasDasMesas;
  readonly sessao: DependenciasDaSessaoDeMesa;
  readonly admin: DependenciasDoAdminDeMesas;
  readonly hostPublico: string;
  readonly chaveDaSessaoDeMesa: string;
  readonly pedidos?: DependenciasDosPedidos;
  readonly atendimento?: DependenciasDoAtendimento;
}

export interface OpcoesDoCardapio {
  readonly dependencias: DependenciasDoCardapio & DependenciasDoCardapioPublico;
  readonly midia?: DependenciasDaMidia;
  readonly hostPublico: string;
}

function registrarCardapio(
  escopo: FastifyInstance,
  opcoes: OpcoesDeIdentidade,
  cardapio: OpcoesDoCardapio,
): void {
  void escopo.register((painel, _opcoes, pronto) => {
    painel.addHook('onRequest', apenasNoHost(opcoes.hosts.painel));
    registrarCardapioNoPainel(painel, opcoes.dependencias, cardapio.dependencias);
    if (cardapio.midia !== undefined) {
      registrarMidiaNoPainel(painel, opcoes.dependencias, cardapio.midia);
    }
    pronto();
  });
  registrarCardapioPublico(escopo, cardapio.dependencias, cardapio.hostPublico);
}

function registrarMesas(escopo: FastifyInstance, opcoes: OpcoesDeIdentidade, mesas: OpcoesDasMesas): void {
  void escopo.register((painel, _opcoes, pronto) => {
    painel.addHook('onRequest', apenasNoHost(opcoes.hosts.painel));
    registrarMesasNoPainel(painel, opcoes.dependencias, mesas.painel);
    pronto();
  });
  void escopo.register((admin, _opcoes, pronto) => {
    admin.addHook('onRequest', apenasNoHost(opcoes.hosts.admin));
    registrarMesasNoAdmin(admin, opcoes.dependencias, mesas.admin);
    pronto();
  });
  registrarMesaPublica(escopo, mesas.sessao, mesas.hostPublico);
  if (mesas.pedidos !== undefined) {
    registrarPedidosDaMesa(escopo, mesas.pedidos, mesas.hostPublico);
  }
  if (mesas.atendimento !== undefined) {
    registrarAtendimentoDaMesa(escopo, mesas.atendimento, mesas.hostPublico);
  }
}

function registrarCobranca(
  escopo: FastifyInstance,
  opcoes: OpcoesDeIdentidade,
  cobranca: OpcoesDaCobranca,
): void {
  void escopo.register((painel, _opcoes, pronto) => {
    painel.addHook('onRequest', apenasNoHost(opcoes.hosts.painel));
    registrarCobrancaNoPainel(painel, opcoes.dependencias, cobranca.assinatura);
    pronto();
  });
  registrarAvisoDePagamento(escopo, cobranca.aviso, opcoes.hosts.painel);
}

function registrarTempoReal(
  escopo: FastifyInstance,
  opcoes: OpcoesDeIdentidade,
  tempoReal: OpcoesDoTempoReal,
): void {
  void escopo.register((painel, _opcoes, pronto) => {
    painel.addHook('onRequest', apenasNoHost(opcoes.hosts.painel));
    registrarFilaNoPainel(painel, opcoes.dependencias, tempoReal.equipe, tempoReal.assinante);
    registrarTelasTvNoPainel(painel, opcoes.dependencias, tempoReal.telasTv);
    registrarTv(painel, tempoReal.telasTv, tempoReal.assinante);
    registrarPushNoPainel(painel, opcoes.dependencias, tempoReal.push);
    pronto();
  });
  registrarTempoRealDaMesa(escopo, tempoReal.assinante, tempoReal.hostPublico);
}

function registrarPlataforma(
  escopo: FastifyInstance,
  opcoes: OpcoesDeIdentidade,
  plataforma: OpcoesDaPlataforma,
): void {
  void escopo.register((painel, _opcoes, pronto) => {
    painel.addHook('onRequest', apenasNoHost(opcoes.hosts.painel));
    registrarAceiteDoConvite(painel, plataforma.dependencias);
    registrarSuporteNoPainel(painel, opcoes.dependencias, plataforma.gestao);
    pronto();
  });
  void escopo.register((admin, _opcoes, pronto) => {
    admin.addHook('onRequest', apenasNoHost(opcoes.hosts.admin));
    registrarPlataformaNoAdmin(admin, opcoes.dependencias, plataforma);
    registrarGestaoNoAdmin(admin, opcoes.dependencias, plataforma.gestao);
    pronto();
  });
}

export function registrarIdentidade(servidor: FastifyInstance, opcoes: OpcoesDeIdentidade): void {
  void servidor.register(async (escopo) => {
    escopo.decorateRequest('sessaoValida', null);
    await escopo.register(
      cookie,
      opcoes.mesas === undefined ? {} : { secret: opcoes.mesas.chaveDaSessaoDeMesa },
    );
    await escopo.register(csrf, {
      cookieKey: COOKIES.csrf,
      cookieOpts: OPCOES_DE_COOKIE,
      getToken: (requisicao) => {
        const valor = requisicao.headers[CABECALHO_CSRF];
        return typeof valor === 'string' ? valor : undefined;
      },
    });
    await escopo.register(rateLimit, {
      global: false,
      nameSpace: 'limite:api:',
      skipOnError: true,
      ...(opcoes.armazenamentoDeLimites === undefined ? {} : { redis: opcoes.armazenamentoDeLimites }),
    });
    registrarRotasDoPainel(escopo, opcoes.dependencias, opcoes.hosts.painel);
    registrarRotasDoAdmin(escopo, opcoes.dependencias, opcoes.hosts.admin);
    if (opcoes.cardapio !== undefined) {
      registrarCardapio(escopo, opcoes, opcoes.cardapio);
    }
    if (opcoes.mesas !== undefined) {
      registrarMesas(escopo, opcoes, opcoes.mesas);
    }
    if (opcoes.cobranca !== undefined) {
      registrarCobranca(escopo, opcoes, opcoes.cobranca);
    }
    if (opcoes.tempoReal !== undefined) {
      registrarTempoReal(escopo, opcoes, opcoes.tempoReal);
    }
    if (opcoes.plataforma !== undefined) {
      registrarPlataforma(escopo, opcoes, opcoes.plataforma);
    }
    if (opcoes.painelDeFilas !== undefined) {
      registrarPainelDeFilas(escopo, {
        ...opcoes.painelDeFilas,
        dependencias: opcoes.dependencias,
        host: opcoes.hosts.admin,
      });
    }
  });
}
