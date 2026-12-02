import type { MensagemPush } from '../portas/notificacoes-push.ts';
import type { DependenciasDoPush } from './dependencias.ts';

export type DesfechoDoPush = 'entregue' | 'expirada' | 'sem-assinatura' | 'indisponivel';

export async function entregarPush(
  dependencias: DependenciasDoPush,
  entrada: { readonly restauranteId: string; readonly assinaturaId: string; readonly mensagem: MensagemPush },
): Promise<DesfechoDoPush> {
  if (!dependencias.enviador.disponivel) {
    return 'indisponivel';
  }
  const assinatura = await dependencias.push.assinatura(entrada.restauranteId, entrada.assinaturaId);
  if (assinatura === null) {
    return 'sem-assinatura';
  }
  const desfecho = await dependencias.enviador.enviar(assinatura, entrada.mensagem);
  if (desfecho === 'expirada') {
    await dependencias.push.apagar(entrada.restauranteId, assinatura.id);
    return 'expirada';
  }
  await dependencias.push.registrarEnvio(entrada.restauranteId, assinatura.id, dependencias.relogio.agora());
  return 'entregue';
}
