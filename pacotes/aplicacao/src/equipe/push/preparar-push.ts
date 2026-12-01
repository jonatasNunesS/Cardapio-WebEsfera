import type { DependenciasDoPush } from './dependencias.ts';
import { mensagemDoPush, type EventoDoPush } from './mensagem.ts';

export const JOB_DE_ENTREGA_DO_PUSH = 'entregar-push';

export interface EventoParaPush {
  readonly eventoId: string;
  readonly restauranteId: string;
  readonly evento: EventoDoPush;
}

// Um job por aparelho: a falha de um não reenvia aos outros. docs/adr/0019-modo-tv-pwa-e-push.md
export async function prepararPush(
  dependencias: Pick<DependenciasDoPush, 'push' | 'enviador' | 'filas'>,
  entrada: EventoParaPush,
): Promise<number> {
  if (!dependencias.enviador.disponivel) {
    return 0;
  }
  const destinos = await dependencias.push.destinos(entrada.restauranteId, entrada.evento.carga.mesaId);
  const mensagem = mensagemDoPush(entrada.evento, destinos.mesaNumero);
  for (const assinatura of destinos.assinaturas) {
    await dependencias.filas.enfileirar({
      nome: JOB_DE_ENTREGA_DO_PUSH,
      idDoJob: `push-${entrada.eventoId}-${assinatura.id}`,
      dados: { assinaturaId: assinatura.id, mensagem },
      restauranteId: entrada.restauranteId,
    });
  }
  return destinos.assinaturas.length;
}
