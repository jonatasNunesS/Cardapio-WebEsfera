import type { ConsultaConfirmada } from './decidir-mudanca.ts';
import type { MotivoDeSuspeita } from './portas/eventos-de-pagamento.ts';
import type { PlanoOferecido } from './portas/repositorio-de-assinaturas.ts';

export const MOEDA_DA_COBRANCA = 'BRL';

// Status não basta: valor, moeda e conta recebedora precisam bater com o plano e conosco: docs/adr/0014-assinaturas-e-cobranca.md
export function divergenciaDaConsulta(
  consulta: ConsultaConfirmada,
  plano: PlanoOferecido,
  contaRecebedora: string,
): MotivoDeSuspeita | null {
  const { assinatura, cobrancas } = consulta;
  if (assinatura.contaRecebedora !== contaRecebedora) {
    return 'conta_divergente';
  }
  if (assinatura.moeda !== MOEDA_DA_COBRANCA) {
    return 'moeda_divergente';
  }
  if (
    assinatura.valorCentavos !== plano.precoCentavos ||
    cobrancas.some((cobranca) => cobranca.valorCentavos !== plano.precoCentavos)
  ) {
    return 'valor_divergente';
  }
  return null;
}
