import { CODIGOS, ErroAplicacao } from '@cardapio/dominio';
import type { DependenciasDoProcessamentoDePagamento } from '../dependencias.ts';
import type { AssinaturaNoProvedor } from '../portas/gateway-pagamento.ts';
import { ABANDONAR_CRIACAO_APOS_MS, resolverCriacoesEmAberto } from '../resolver-criacoes.ts';
import { aplicarConsulta, alertarSuspeita } from './processar-evento-pagamento.ts';

export type DesfechoDaConciliacao =
  | 'sem-assinatura'
  | 'recurso-inexistente'
  | 'referencia-invalida'
  | 'aplicado'
  | 'sem-mudanca'
  | 'suspeito'
  | 'pago-apos-cancelamento';

export async function conciliarAssinatura(
  dependencias: Omit<DependenciasDoProcessamentoDePagamento, 'eventos'>,
  restauranteId: string,
): Promise<DesfechoDaConciliacao> {
  const agora = dependencias.relogio.agora();
  await resolverCriacoesEmAberto(
    dependencias,
    restauranteId,
    new Date(agora.getTime() - ABANDONAR_CRIACAO_APOS_MS),
  );
  const atual = await dependencias.assinaturas.assinaturaAtual(restauranteId);
  if (atual === null) {
    return 'sem-assinatura';
  }
  const [assinatura, cobrancas] = await Promise.all([
    dependencias.gateway.consultarAssinatura(atual.mpAssinaturaId),
    dependencias.gateway.listarCobrancas(atual.mpAssinaturaId),
  ]);
  if (assinatura === null) {
    return 'recurso-inexistente';
  }
  if (assinatura.referenciaExterna !== restauranteId) {
    return 'referencia-invalida';
  }
  await alertarSeHouverDuasAutorizadas(dependencias, restauranteId, assinatura);
  const desfecho = await aplicarConsulta(dependencias, { assinatura, cobrancas }, 'conciliarAssinatura');
  if (desfecho.tipo === 'suspeito') {
    alertarSuspeita(dependencias.relator, 'conciliarAssinatura', { restauranteId, motivo: desfecho.motivo });
  }
  return desfecho.tipo;
}

export const ASSINATURAS_CONFERIDAS = 5;

// As anteriores também são reconsultadas: pagamento depois do cancelamento e duas autorizadas.
async function alertarSeHouverDuasAutorizadas(
  dependencias: Omit<DependenciasDoProcessamentoDePagamento, 'eventos'>,
  restauranteId: string,
  atual: AssinaturaNoProvedor,
): Promise<void> {
  const ids = await dependencias.assinaturas.idsNoProvedor(restauranteId, ASSINATURAS_CONFERIDAS);
  const outras: (AssinaturaNoProvedor | null)[] = [];
  for (const id of ids.filter((item) => item !== atual.id)) {
    const [assinatura, cobrancas] = await Promise.all([
      dependencias.gateway.consultarAssinatura(id),
      dependencias.gateway.listarCobrancas(id),
    ]);
    outras.push(assinatura);
    if (assinatura?.referenciaExterna === restauranteId) {
      await aplicarConsulta(dependencias, { assinatura, cobrancas }, 'conciliarAssinatura');
    }
  }
  const autorizadas = [atual, ...outras]
    .filter((item) => item?.situacao === 'autorizada' && item.referenciaExterna === restauranteId)
    .map((item) => item?.id ?? '')
    .sort();
  if (autorizadas.length > 1) {
    dependencias.relator.reportar(
      new ErroAplicacao(CODIGOS.PAGAMENTO_CONCILIAR_DUAS_AUTORIZADAS, 'Mais de uma assinatura autorizada', {
        modulo: 'cobranca',
        casoDeUso: 'conciliarAssinatura',
        dados: { restauranteId, assinaturas: autorizadas.join(',') },
      }),
    );
  }
}
