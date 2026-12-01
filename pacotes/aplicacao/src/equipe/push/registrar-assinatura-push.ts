import { CODIGOS, criarErroDeNegocio, Resultado, type ErroDeNegocio } from '@cardapio/dominio';
import type { AcessoAoRestaurante } from '../../compartilhado/acesso.ts';
import { semPermissaoNaFila } from '../desfechos.ts';
import type { AssinaturaPushNova } from '../portas/notificacoes-push.ts';
import type { DependenciasDoPush } from './dependencias.ts';

const SEM_USUARIO = criarErroDeNegocio(
  CODIGOS.EQUIPE_ACAO_SEM_PERMISSAO,
  'Só uma conta do painel ativa as notificações.',
);

export async function registrarAssinaturaPush(
  dependencias: Pick<DependenciasDoPush, 'push' | 'relogio'>,
  acesso: AcessoAoRestaurante,
  assinatura: AssinaturaPushNova,
): Promise<Resultado<null, ErroDeNegocio>> {
  const proibido = semPermissaoNaFila(acesso);
  if (proibido !== undefined || acesso.usuarioId === undefined) {
    return Resultado.falha(proibido ?? SEM_USUARIO);
  }
  await dependencias.push.salvar(acesso, acesso.usuarioId, assinatura, dependencias.relogio.agora());
  return Resultado.ok(null);
}
