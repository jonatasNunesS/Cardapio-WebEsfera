import { CODIGOS, ErroAplicacao } from '@cardapio/dominio';
import { ErroEstadoInconsistente } from '../../compartilhado/erros/erro-estado-inconsistente.ts';
import { decidirPelaConsulta, type ConsultaConfirmada } from '../decidir-mudanca.ts';
import type { DependenciasDoProcessamentoDePagamento } from '../dependencias.ts';
import type { EventoEmProcessamento } from '../portas/eventos-de-pagamento.ts';
import type { GatewayPagamento } from '../portas/gateway-pagamento.ts';
import type { MotivoDeSuspeita } from '../portas/eventos-de-pagamento.ts';
import type { PagoAposCancelamento } from '../portas/repositorio-de-assinaturas.ts';
import { divergenciaDaConsulta } from '../conferir-consulta.ts';

export const TOPICOS_DE_PAGAMENTO = {
  assinatura: 'subscription_preapproval',
  cobranca: 'subscription_authorized_payment',
} as const;

const PADRAO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export type DesfechoDoPagamento =
  | 'ja-processado'
  | 'ignorado'
  | 'recurso-inexistente'
  | 'referencia-invalida'
  | 'aplicado'
  | 'sem-mudanca'
  | 'suspeito'
  | 'pago-apos-cancelamento';

export type DesfechoDaAplicacao =
  | { readonly tipo: 'aplicado' | 'sem-mudanca' | 'referencia-invalida' | 'pago-apos-cancelamento' }
  | { readonly tipo: 'suspeito'; readonly motivo: MotivoDeSuspeita };

async function consultar(
  gateway: GatewayPagamento,
  evento: EventoEmProcessamento,
): Promise<ConsultaConfirmada | null> {
  if (evento.topico === TOPICOS_DE_PAGAMENTO.assinatura) {
    const assinatura = await gateway.consultarAssinatura(evento.recursoId);
    return assinatura === null ? null : { assinatura, cobrancas: [] };
  }
  const cobranca = await gateway.consultarCobranca(evento.recursoId);
  if (cobranca === null) {
    return null;
  }
  const assinatura = await gateway.consultarAssinatura(cobranca.assinaturaId);
  return assinatura === null ? null : { assinatura, cobrancas: [cobranca] };
}

export async function aplicarConsulta(
  dependencias: Pick<
    DependenciasDoProcessamentoDePagamento,
    'assinaturas' | 'relogio' | 'contaRecebedora' | 'relator'
  >,
  consulta: ConsultaConfirmada,
  casoDeUso: string,
): Promise<DesfechoDaAplicacao> {
  const restauranteId = consulta.assinatura.referenciaExterna ?? '';
  if (!PADRAO_UUID.test(restauranteId)) {
    return { tipo: 'referencia-invalida' };
  }
  const conferencia: { motivo: MotivoDeSuspeita | null; pagos: readonly PagoAposCancelamento[] } = {
    motivo: null,
    pagos: [],
  };
  const desfecho = await dependencias.assinaturas.alterarComTrava(
    { restauranteId, mpAssinaturaId: consulta.assinatura.id },
    (estado) => {
      conferencia.motivo =
        estado.assinatura === null
          ? null
          : divergenciaDaConsulta(consulta, estado.assinatura.plano, dependencias.contaRecebedora);
      if (conferencia.motivo !== null) {
        return null;
      }
      const mudanca = decidirPelaConsulta(consulta, dependencias.relogio.agora())(estado);
      conferencia.pagos = mudanca?.pagosAposCancelamento ?? [];
      return mudanca;
    },
  );
  if (desfecho === 'assinatura-desconhecida') {
    return assinaturaDesconhecida(dependencias, restauranteId, casoDeUso);
  }
  if (conferencia.motivo !== null) {
    return { tipo: 'suspeito', motivo: conferencia.motivo };
  }
  if (desfecho === 'aplicada' && conferencia.pagos.length > 0) {
    alertarPagoAposCancelamento(dependencias.relator, casoDeUso, restauranteId, conferencia.pagos);
    return { tipo: 'pago-apos-cancelamento' };
  }
  return { tipo: desfecho === 'aplicada' ? 'aplicado' : 'sem-mudanca' };
}

function alertarPagoAposCancelamento(
  relator: DependenciasDoProcessamentoDePagamento['relator'],
  casoDeUso: string,
  restauranteId: string,
  pagos: readonly PagoAposCancelamento[],
): void {
  for (const pago of pagos) {
    relator.reportar(
      new ErroAplicacao(CODIGOS.PAGAMENTO_PAGO_APOS_CANCELAMENTO, 'Pagamento de assinatura cancelada', {
        modulo: 'cobranca',
        casoDeUso,
        dados: { restauranteId, mpAssinaturaId: pago.mpAssinaturaId, mpCobrancaId: pago.mpCobrancaId },
      }),
    );
  }
}

// Só uma criação em aberto explica um ID que ainda não guardamos; fora disso, é suspeito.
async function assinaturaDesconhecida(
  dependencias: Pick<DependenciasDoProcessamentoDePagamento, 'assinaturas'>,
  restauranteId: string,
  casoDeUso: string,
): Promise<DesfechoDaAplicacao> {
  const abertas = await dependencias.assinaturas.criacoesEmAberto(restauranteId);
  if (abertas.length > 0) {
    throw new ErroEstadoInconsistente(
      CODIGOS.PAGAMENTO_PROCESSAR_ASSINATURA_DESCONHECIDA,
      'A assinatura consultada ainda está sendo criada neste restaurante',
      { modulo: 'cobranca', casoDeUso, restauranteId },
    );
  }
  return { tipo: 'suspeito', motivo: 'assinatura_divergente' };
}

export function alertarSuspeita(
  relator: DependenciasDoProcessamentoDePagamento['relator'],
  casoDeUso: string,
  dados: Readonly<Record<string, string>>,
): void {
  relator.reportar(
    new ErroAplicacao(
      CODIGOS.PAGAMENTO_PROCESSAR_CONSULTA_SUSPEITA,
      'Reconsulta do Mercado Pago divergente',
      {
        modulo: 'cobranca',
        casoDeUso,
        dados,
      },
    ),
  );
}

function avisarReferenciaInvalida(dependencias: DependenciasDoProcessamentoDePagamento, eventoId: string) {
  dependencias.relator.reportar(
    new ErroAplicacao(CODIGOS.PAGAMENTO_PROCESSAR_REFERENCIA_INVALIDA, 'Assinatura sem restaurante válido', {
      modulo: 'cobranca',
      casoDeUso: 'processarEventoPagamento',
      dados: { eventoId },
    }),
  );
}

async function processar(
  dependencias: DependenciasDoProcessamentoDePagamento,
  eventoId: string,
  evento: EventoEmProcessamento,
): Promise<DesfechoDoPagamento> {
  const conhecido = Object.values<string>(TOPICOS_DE_PAGAMENTO).includes(evento.topico);
  if (!conhecido) {
    return 'ignorado';
  }
  const consulta = await consultar(dependencias.gateway, evento);
  if (consulta === null) {
    return 'recurso-inexistente';
  }
  const desfecho = await aplicarConsulta(dependencias, consulta, 'processarEventoPagamento');
  if (desfecho.tipo === 'referencia-invalida') {
    avisarReferenciaInvalida(dependencias, eventoId);
  }
  if (desfecho.tipo === 'suspeito') {
    await dependencias.eventos.marcarSuspeito(eventoId, desfecho.motivo);
    alertarSuspeita(dependencias.relator, 'processarEventoPagamento', { eventoId, motivo: desfecho.motivo });
  }
  return desfecho.tipo;
}

export async function processarEventoPagamento(
  dependencias: DependenciasDoProcessamentoDePagamento,
  eventoId: string,
): Promise<DesfechoDoPagamento> {
  const evento = await dependencias.eventos.iniciar(eventoId, dependencias.relogio.agora());
  if (evento === null) {
    return 'ja-processado';
  }
  const desfecho = await processar(dependencias, eventoId, evento);
  await dependencias.eventos.concluir(eventoId, dependencias.relogio.agora());
  return desfecho;
}
