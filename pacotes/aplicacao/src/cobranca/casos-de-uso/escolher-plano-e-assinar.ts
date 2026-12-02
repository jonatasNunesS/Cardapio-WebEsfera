import {
  CODIGOS,
  criarErroDeNegocio,
  ehEmailValido,
  normalizarEmail,
  Resultado,
  type ErroDeNegocio,
} from '@cardapio/dominio';
import type { AcessoAoRestaurante } from '../../compartilhado/acesso.ts';
import type { DependenciasDaAssinatura } from '../dependencias.ts';
import { resolverCriacoesEmAberto } from '../resolver-criacoes.ts';

export interface PedidoDePlano {
  readonly codigoDoPlano: string;
  readonly emailDoPagador: string;
  readonly chaveDeIdempotencia: string;
}

export interface CheckoutDaAssinatura {
  readonly initPoint: string;
}

const falha = (codigo: string, mensagem: string, detalhes?: Readonly<Record<string, unknown>>) =>
  Resultado.falha(criarErroDeNegocio(codigo, mensagem, detalhes));

export const CRIACAO_RECENTE_MS = 2 * 60_000;

// Uma criação aberta recente é outro pedido em curso; antiga, resolvemos pelo e-mail antes de criar outra.
async function iniciarCriacao(
  dependencias: DependenciasDaAssinatura,
  restauranteId: string,
  planoId: string,
  emailDoPagador: string,
): Promise<{ readonly criacaoId: string } | 'em-andamento'> {
  const agora = dependencias.relogio.agora();
  const primeira = await dependencias.assinaturas.iniciarCriacao(
    restauranteId,
    { planoId, emailDoPagador },
    agora,
  );
  if (primeira !== 'em-andamento') {
    return primeira;
  }
  const desfechos = await resolverCriacoesEmAberto(
    dependencias,
    restauranteId,
    new Date(agora.getTime() - CRIACAO_RECENTE_MS),
  );
  return desfechos.includes('abandonada')
    ? dependencias.assinaturas.iniciarCriacao(restauranteId, { planoId, emailDoPagador }, agora)
    : 'em-andamento';
}

export async function escolherPlanoEAssinar(
  dependencias: DependenciasDaAssinatura,
  acesso: AcessoAoRestaurante,
  pedido: PedidoDePlano,
): Promise<Resultado<CheckoutDaAssinatura, ErroDeNegocio>> {
  if (acesso.papel !== 'dono') {
    return falha(CODIGOS.ASSINATURA_ESCOLHER_SEM_PERMISSAO, 'Só o dono escolhe o plano.');
  }
  const email = normalizarEmail(pedido.emailDoPagador);
  if (!ehEmailValido(email)) {
    return falha(
      CODIGOS.ASSINATURA_ESCOLHER_EMAIL_INVALIDO,
      'Informe o e-mail da sua conta do Mercado Pago.',
      {
        campo: 'emailDoPagador',
      },
    );
  }
  const planos = await dependencias.assinaturas.listarPlanos();
  const plano = planos.find((item) => item.codigo === pedido.codigoDoPlano);
  if (plano === undefined) {
    return falha(CODIGOS.ASSINATURA_ESCOLHER_PLANO_INVALIDO, 'Este plano não está disponível.', {
      campo: 'codigoDoPlano',
    });
  }
  const atual = await dependencias.assinaturas.assinaturaAtual(acesso.restauranteId);
  if (atual !== null && atual.situacao !== 'pendente') {
    return falha(
      CODIGOS.ASSINATURA_ESCOLHER_JA_AUTORIZADA,
      'Você já tem uma assinatura. Para trocar de plano, fale com o suporte.',
    );
  }
  if (atual?.plano.id === plano.id) {
    return Resultado.ok({ initPoint: atual.initPoint });
  }
  const criacao = await iniciarCriacao(dependencias, acesso.restauranteId, plano.id, email);
  if (criacao === 'em-andamento') {
    return falha(
      CODIGOS.ASSINATURA_ESCOLHER_EM_ANDAMENTO,
      'Já estamos criando a sua assinatura. Tente de novo em alguns minutos.',
    );
  }
  const criada = await dependencias.gateway.criarAssinatura({
    referenciaExterna: acesso.restauranteId,
    motivo: `Cardápio WebEsfera - Plano ${plano.nome}`,
    valorCentavos: plano.precoCentavos,
    emailDoPagador: email,
    urlDeRetorno: dependencias.urlDeRetorno,
  });
  const guardada = await dependencias.assinaturas.guardarNova(
    acesso.restauranteId,
    {
      planoId: plano.id,
      mpAssinaturaId: criada.id,
      situacao: criada.situacao,
      initPoint: criada.initPoint,
      proximaCobrancaEm: criada.proximaCobrancaEm,
    },
    criacao.criacaoId,
  );
  return Resultado.ok({ initPoint: guardada.initPoint });
}
