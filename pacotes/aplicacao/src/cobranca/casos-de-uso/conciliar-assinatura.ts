import type { DependenciasDoProcessamentoDePagamento } from '../dependencias.ts';
import { ABANDONAR_CRIACAO_APOS_MS, resolverCriacoesEmAberto } from '../resolver-criacoes.ts';
import { aplicarConsulta, alertarSuspeita } from './processar-evento-pagamento.ts';

export type DesfechoDaConciliacao =
  'sem-assinatura' | 'recurso-inexistente' | 'referencia-invalida' | 'aplicado' | 'sem-mudanca' | 'suspeito';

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
  const desfecho = await aplicarConsulta(dependencias, { assinatura, cobrancas }, 'conciliarAssinatura');
  if (desfecho.tipo === 'suspeito') {
    alertarSuspeita(dependencias.relator, 'conciliarAssinatura', { restauranteId, motivo: desfecho.motivo });
  }
  return desfecho.tipo;
}
