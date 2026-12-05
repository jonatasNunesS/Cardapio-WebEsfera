import type { RespostaCardapioPublico } from '@cardapio/contratos';
import { AberturaDaMesa } from '@cardapio/ui';
import type { MesaLembrada } from '../dados/lembranca.ts';

export interface PropriedadesAbertura {
  readonly mesa: MesaLembrada;
  readonly cardapio: RespostaCardapioPublico;
  readonly aoContinuar: () => void;
}

export function Abertura({ mesa, cardapio, aoContinuar }: PropriedadesAbertura) {
  const { personalizacao } = cardapio;
  return (
    <AberturaDaMesa
      nomeDoRestaurante={cardapio.restaurante.nome}
      numeroDaMesa={mesa.numero}
      logoUrl={personalizacao?.logoUrl ?? null}
      capaUrl={personalizacao?.capaUrl ?? null}
      frase={personalizacao?.frase ?? ''}
      boasVindas={personalizacao?.textos.boasVindas ?? ''}
      aoContinuar={aoContinuar}
    />
  );
}
