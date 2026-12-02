import type { DependenciasDoProcessamentoDePagamento } from './dependencias.ts';
import { MOEDA_DA_COBRANCA } from './conferir-consulta.ts';
import type { AssinaturaNoProvedor } from './portas/gateway-pagamento.ts';
import type { CriacaoEmAberto, PlanoOferecido } from './portas/repositorio-de-assinaturas.ts';

export const ABANDONAR_CRIACAO_APOS_MS = 48 * 3600_000;

type Dependencias = Pick<
  DependenciasDoProcessamentoDePagamento,
  'assinaturas' | 'gateway' | 'relogio' | 'contaRecebedora'
>;

function confere(
  achada: AssinaturaNoProvedor,
  restauranteId: string,
  plano: PlanoOferecido,
  contaRecebedora: string,
): boolean {
  return (
    achada.referenciaExterna === restauranteId &&
    achada.contaRecebedora === contaRecebedora &&
    achada.moeda === MOEDA_DA_COBRANCA &&
    achada.valorCentavos === plano.precoCentavos
  );
}

async function resolverUma(
  dependencias: Dependencias,
  restauranteId: string,
  criacao: CriacaoEmAberto,
  abandonarAntesDe: Date,
): Promise<'ligada' | 'abandonada' | 'aguardando'> {
  const plano = (await dependencias.assinaturas.listarPlanos()).find((item) => item.id === criacao.planoId);
  const achadas = await dependencias.gateway.buscarPorEmailDoPagador(criacao.emailDoPagador);
  const achada =
    plano === undefined
      ? undefined
      : achadas.find((item) => confere(item, restauranteId, plano, dependencias.contaRecebedora));
  if (achada !== undefined && plano !== undefined) {
    await dependencias.assinaturas.guardarNova(
      restauranteId,
      {
        planoId: plano.id,
        mpAssinaturaId: achada.id,
        situacao: achada.situacao,
        initPoint: achada.initPoint,
        proximaCobrancaEm: achada.proximaCobrancaEm,
      },
      criacao.id,
    );
    return 'ligada';
  }
  if (criacao.criadaEm.getTime() <= abandonarAntesDe.getTime()) {
    await dependencias.assinaturas.abandonarCriacao(restauranteId, criacao.id, dependencias.relogio.agora());
    return 'abandonada';
  }
  return 'aguardando';
}

// A busca usa o filtro documentado payer_email e confere o external_reference: docs/adr/0014-assinaturas-e-cobranca.md
export async function resolverCriacoesEmAberto(
  dependencias: Dependencias,
  restauranteId: string,
  abandonarAntesDe: Date,
): Promise<readonly ('ligada' | 'abandonada' | 'aguardando')[]> {
  const abertas = await dependencias.assinaturas.criacoesEmAberto(restauranteId);
  const desfechos: ('ligada' | 'abandonada' | 'aguardando')[] = [];
  for (const criacao of abertas) {
    desfechos.push(await resolverUma(dependencias, restauranteId, criacao, abandonarAntesDe));
  }
  return desfechos;
}
