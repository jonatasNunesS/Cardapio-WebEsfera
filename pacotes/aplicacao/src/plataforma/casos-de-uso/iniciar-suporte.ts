import {
  DURACAO_DO_SUPORTE_MS,
  Resultado,
  validarMotivoDoAdmin,
  type ErroDeNegocio,
} from '@cardapio/dominio';
import { RESTAURANTE_NAO_ENCONTRADO } from '../falhas.ts';
import type { DependenciasDaGestao } from '../gestao.ts';
import type { AcessoDoAdmin } from '../portas/repositorio-da-plataforma.ts';
import type { AcessoDeSuporte } from '../portas/repositorio-de-suporte.ts';

const HORARIO = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function avisarDono(
  dependencias: Pick<DependenciasDaGestao, 'email' | 'urlDoPainel'>,
  aviso: { readonly email: string; readonly restaurante: string; readonly acesso: AcessoDeSuporte },
): Promise<void> {
  return dependencias.email.enviar({
    para: aviso.email,
    assunto: 'Acesso de suporte ao seu restaurante',
    texto: [
      `A equipe da WebEsfera abriu um acesso de suporte, só de leitura, ao restaurante ${aviso.restaurante}.`,
      `Início: ${HORARIO.format(aviso.acesso.iniciadoEm)}. Termina até ${HORARIO.format(aviso.acesso.expiraEm)}.`,
      `Motivo: ${aviso.acesso.motivo}`,
      '',
      `O registro fica no seu painel, em Acessos de suporte: ${dependencias.urlDoPainel}/suporte`,
      'Se você não reconhece este acesso, responda este e-mail.',
    ].join('\n'),
  });
}

export async function iniciarSuporte(
  dependencias: Pick<DependenciasDaGestao, 'plataforma' | 'suporte' | 'email' | 'relogio' | 'urlDoPainel'>,
  acesso: AcessoDoAdmin,
  pedido: { readonly slug: string; readonly motivo: string },
): Promise<Resultado<AcessoDeSuporte, ErroDeNegocio>> {
  const motivo = validarMotivoDoAdmin(pedido.motivo);
  if (!motivo.ok) {
    return motivo;
  }
  const restauranteId = await dependencias.plataforma.resolver(acesso, pedido.slug);
  if (restauranteId === null) {
    return Resultado.falha(RESTAURANTE_NAO_ENCONTRADO);
  }
  const agora = dependencias.relogio.agora();
  const inicio = await dependencias.suporte.iniciar(acesso, restauranteId, {
    motivo: motivo.valor,
    iniciadoEm: agora,
    expiraEm: new Date(agora.getTime() + DURACAO_DO_SUPORTE_MS),
  });
  if (inicio.tipo === 'iniciado' && inicio.dono !== null) {
    await avisarDono(dependencias, {
      email: inicio.dono.email,
      restaurante: inicio.restaurante,
      acesso: inicio.acesso,
    });
  }
  return Resultado.ok(inicio.acesso);
}
