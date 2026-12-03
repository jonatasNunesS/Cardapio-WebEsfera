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

// O 409 vale só enquanto a chamada ao Mercado Pago está em curso: docs/adr/0014-assinaturas-e-cobranca.md
async function semCriacaoEmCurso(
  dependencias: DependenciasDaAssinatura,
  restauranteId: string,
): Promise<boolean> {
  const agora = dependencias.relogio.agora();
  const desfechos = await resolverCriacoesEmAberto(
    dependencias,
    restauranteId,
    new Date(agora.getTime() - CRIACAO_RECENTE_MS),
  );
  return !desfechos.includes('aguardando');
}

// A pendente só é cancelada depois de reconsultada: se já foi paga, quem aplica é o worker.
async function cancelarPendente(
  dependencias: DependenciasDaAssinatura,
  mpAssinaturaId: string,
): Promise<'cancelada' | 'ja-paga'> {
  const noProvedor = await dependencias.gateway.consultarAssinatura(mpAssinaturaId);
  if (noProvedor !== null && noProvedor.situacao !== 'pendente') {
    return noProvedor.situacao === 'cancelada' ? 'cancelada' : 'ja-paga';
  }
  if (noProvedor !== null) {
    await dependencias.gateway.cancelarAssinatura(mpAssinaturaId);
  }
  return 'cancelada';
}

const emAndamento = () =>
  falha(
    CODIGOS.ASSINATURA_ESCOLHER_EM_ANDAMENTO,
    'Já estamos criando a sua assinatura. Tente de novo em alguns minutos.',
  );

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
  if (!(await semCriacaoEmCurso(dependencias, acesso.restauranteId))) {
    return emAndamento();
  }
  const atual = await dependencias.assinaturas.assinaturaAtual(acesso.restauranteId);
  if (atual !== null && atual.situacao !== 'pendente') {
    return falha(
      CODIGOS.ASSINATURA_ESCOLHER_JA_AUTORIZADA,
      'Você já tem uma assinatura. Para trocar de plano, fale com o suporte.',
    );
  }
  if (atual !== null && (await cancelarPendente(dependencias, atual.mpAssinaturaId)) === 'ja-paga') {
    return falha(
      CODIGOS.ASSINATURA_ESCOLHER_JA_AUTORIZADA,
      'Seu pagamento já foi recebido. A confirmação aparece aqui em alguns minutos.',
    );
  }
  const criacao = await dependencias.assinaturas.iniciarCriacao(
    acesso.restauranteId,
    { planoId: plano.id, emailDoPagador: email },
    dependencias.relogio.agora(),
  );
  if (criacao === 'em-andamento') {
    return emAndamento();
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
