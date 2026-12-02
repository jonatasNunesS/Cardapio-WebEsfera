import { CODIGOS, criarErroDeNegocio, ErroAplicacao, Resultado, type ErroDeNegocio } from '@cardapio/dominio';
import type { DependenciasDoAviso } from '../dependencias.ts';

export const AVISOS_INVALIDOS_ATE_O_ALERTA = 10;

export interface AvisoDoMercadoPago {
  readonly assinatura: string;
  readonly xRequestId: string;
  readonly dataId: string;
  readonly topico: string;
  readonly origem: string;
}

const PADRAO_DO_REQUEST_ID = /^[A-Za-z0-9_.:-]{1,128}$/;
const PADRAO_DO_RECURSO = /^[a-z0-9_-]{1,64}$/;
const PADRAO_DO_TOPICO = /^[a-z_.]{1,64}$/;

export const AVISO_RECUSADO = criarErroDeNegocio(
  CODIGOS.PAGAMENTO_AVISO_ASSINATURA_INVALIDA,
  'Assinatura do aviso inválida.',
);

async function registrarAvisoInvalido(dependencias: DependenciasDoAviso, origem: string): Promise<void> {
  const tentativas = await dependencias.tentativas.registrar(origem);
  if (tentativas === AVISOS_INVALIDOS_ATE_O_ALERTA) {
    dependencias.relator.reportar(
      new ErroAplicacao(
        CODIGOS.PAGAMENTO_AVISO_ASSINATURA_INVALIDA,
        'Muitos avisos de pagamento sem assinatura válida',
        {
          modulo: 'cobranca',
          casoDeUso: 'receberAvisoDePagamento',
          dados: { origem, tentativas },
        },
      ),
    );
  }
}

const AVISO_FORA_DO_PRAZO = criarErroDeNegocio(
  CODIGOS.PAGAMENTO_AVISO_FORA_DO_PRAZO,
  'Aviso de pagamento fora da tolerância de tempo.',
);

function alertarForaDoPrazo(dependencias: DependenciasDoAviso, origem: string): void {
  dependencias.relator.reportar(
    new ErroAplicacao(CODIGOS.PAGAMENTO_AVISO_FORA_DO_PRAZO, 'Aviso de pagamento com ts fora da tolerância', {
      modulo: 'cobranca',
      casoDeUso: 'receberAvisoDePagamento',
      dados: { origem },
    }),
  );
}

// Sem x-request-id, a chave do evento vem do próprio x-signature (ts e v1): docs/adr/0014-assinaturas-e-cobranca.md
function chaveDoAviso(aviso: AvisoDoMercadoPago): string {
  return aviso.xRequestId === ''
    ? `sem-request-id:${aviso.assinatura.replace(/[^A-Za-z0-9_.:-]/g, '_')}`.slice(0, 128)
    : aviso.xRequestId;
}

export async function receberAvisoDePagamento(
  dependencias: DependenciasDoAviso,
  aviso: AvisoDoMercadoPago,
): Promise<Resultado<{ readonly eventoId: string }, ErroDeNegocio>> {
  const dataId = aviso.dataId.toLowerCase();
  const verificacao = dependencias.verificador.verificar({
    assinatura: aviso.assinatura,
    xRequestId: aviso.xRequestId,
    dataId,
  });
  if (verificacao === 'fora-do-prazo') {
    alertarForaDoPrazo(dependencias, aviso.origem);
    return Resultado.falha(AVISO_FORA_DO_PRAZO);
  }
  if (verificacao === 'invalido') {
    await registrarAvisoInvalido(dependencias, aviso.origem);
    return Resultado.falha(AVISO_RECUSADO);
  }
  const chave = chaveDoAviso(aviso);
  if (
    !PADRAO_DO_REQUEST_ID.test(chave) ||
    !PADRAO_DO_RECURSO.test(dataId) ||
    !PADRAO_DO_TOPICO.test(aviso.topico)
  ) {
    return Resultado.falha(
      criarErroDeNegocio(CODIGOS.PAGAMENTO_AVISO_DADOS_INVALIDOS, 'Aviso de pagamento fora do formato.'),
    );
  }
  const registrado = await dependencias.avisos.registrar({
    xRequestId: chave,
    topico: aviso.topico,
    recursoId: dataId,
  });
  if (!registrado.processado) {
    await dependencias.processamento.avisar(registrado.eventoId);
  }
  return Resultado.ok({ eventoId: registrado.eventoId });
}
