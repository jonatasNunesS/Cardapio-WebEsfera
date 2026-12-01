import type { MensagemPush } from '../portas/notificacoes-push.ts';

export type EventoDoPush =
  | {
      readonly tipo: 'ChamadoCriado';
      readonly carga: { readonly tipo: 'garcom' | 'conta'; readonly mesaId: string };
    }
  | { readonly tipo: 'PedidoCriado'; readonly carga: { readonly numero: number; readonly mesaId: string } }
  | {
      readonly tipo: 'PedidoCancelado';
      readonly carga: { readonly numero: number; readonly mesaId: string };
    };

export const CAMINHO_DA_FILA = '/fila';

export function mensagemDoPush(evento: EventoDoPush, mesaNumero: number | null): MensagemPush {
  const mesa = mesaNumero === null ? 'Uma mesa' : `Mesa ${String(mesaNumero)}`;
  const base = { tipo: evento.tipo, mesaId: evento.carga.mesaId, url: CAMINHO_DA_FILA };
  switch (evento.tipo) {
    case 'ChamadoCriado':
      return {
        ...base,
        titulo: evento.carga.tipo === 'conta' ? `${mesa} pediu a conta` : `${mesa} chamou o garçom`,
        corpo: 'Toque para abrir a fila.',
      };
    case 'PedidoCriado':
      return {
        ...base,
        titulo: `Pedido ${String(evento.carga.numero)} da ${mesa.toLowerCase()}`,
        corpo: 'Novo pedido na fila.',
      };
    case 'PedidoCancelado':
      return {
        ...base,
        titulo: `${mesa} cancelou o pedido ${String(evento.carga.numero)}`,
        corpo: 'Não prepare.',
      };
  }
}
