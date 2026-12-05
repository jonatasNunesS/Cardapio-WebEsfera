import {
  CODIGOS,
  criarErroDeNegocio,
  Resultado,
  validarMotivoDoAdmin,
  validarSlugDoAdmin,
  type ErroDeNegocio,
} from '@cardapio/dominio';
import { RESTAURANTE_NAO_ENCONTRADO } from '../falhas.ts';
import type { DependenciasDaGestao } from '../gestao.ts';
import type { AcessoDoAdmin } from '../portas/repositorio-da-plataforma.ts';

const SEM_CONFIRMACAO = criarErroDeNegocio(
  CODIGOS.PLATAFORMA_TROCAR_SLUG_SEM_CONFIRMACAO,
  'Digite o endereço novo de novo, igual, para confirmar.',
  { campo: 'confirmacao' },
);
const IGUAL = criarErroDeNegocio(CODIGOS.PLATAFORMA_TROCAR_SLUG_IGUAL, 'O endereço novo é igual ao atual.', {
  campo: 'slugNovo',
});
const OCUPADO = criarErroDeNegocio(
  CODIGOS.PLATAFORMA_TROCAR_SLUG_OCUPADO,
  'Este endereço já é ou já foi de outro restaurante.',
  { campo: 'slugNovo' },
);

export interface PedidoDeTrocaDeSlug {
  readonly slug: string;
  readonly slugNovo: string;
  readonly confirmacao: string;
  readonly motivo: string;
}

function validar(
  pedido: PedidoDeTrocaDeSlug,
): Resultado<{ slugNovo: string; motivo: string }, ErroDeNegocio> {
  const slugNovo = validarSlugDoAdmin(pedido.slugNovo);
  if (!slugNovo.ok) {
    return slugNovo;
  }
  if (pedido.confirmacao.trim().toLowerCase() !== slugNovo.valor) {
    return Resultado.falha(SEM_CONFIRMACAO);
  }
  const motivo = validarMotivoDoAdmin(pedido.motivo);
  return motivo.ok ? Resultado.ok({ slugNovo: slugNovo.valor, motivo: motivo.valor }) : motivo;
}

export async function trocarSlug(
  dependencias: Pick<DependenciasDaGestao, 'plataforma' | 'gestao' | 'relogio'>,
  acesso: AcessoDoAdmin,
  pedido: PedidoDeTrocaDeSlug,
): Promise<Resultado<{ readonly slug: string }, ErroDeNegocio>> {
  const valido = validar(pedido);
  if (!valido.ok) {
    return valido;
  }
  const restauranteId = await dependencias.plataforma.resolver(acesso, pedido.slug);
  if (restauranteId === null) {
    return Resultado.falha(RESTAURANTE_NAO_ENCONTRADO);
  }
  const desfecho = await dependencias.gestao.trocarSlug(
    acesso,
    restauranteId,
    valido.valor,
    dependencias.relogio.agora(),
  );
  if (desfecho === 'igual') {
    return Resultado.falha(IGUAL);
  }
  return desfecho === 'ocupado' ? Resultado.falha(OCUPADO) : Resultado.ok({ slug: valido.valor.slugNovo });
}
