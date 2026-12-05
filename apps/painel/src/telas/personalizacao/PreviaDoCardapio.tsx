import '@cardapio/ui/fontes/cardapio.css';
import type { CorpoPublicarPersonalizacao, RespostaPersonalizacao } from '@cardapio/contratos';
import { reportarErroWeb } from '@cardapio/observabilidade/web';
import { AberturaDaMesa, aplicarTemaRestaurante, AvisoDeFechado } from '@cardapio/ui';
import { useEffect, useRef, useState } from 'react';
import { corDaPrevia } from './cor-da-previa.ts';
import estilos from './Personalizacao.module.css';

export interface PropriedadesPreviaDoCardapio {
  readonly dados: CorpoPublicarPersonalizacao;
  readonly publicada: RespostaPersonalizacao;
  readonly logoUrl: string | null;
  readonly capaUrl: string | null;
}

function Alternador({
  fechado,
  aoMudar,
}: {
  readonly fechado: boolean;
  readonly aoMudar: (fechado: boolean) => void;
}) {
  return (
    <div className={estilos.alternador} role="group" aria-label="Situação na prévia">
      {[false, true].map((valor) => (
        <button
          key={String(valor)}
          type="button"
          className={estilos.opcao}
          aria-pressed={fechado === valor}
          onClick={() => {
            aoMudar(valor);
          }}
        >
          {valor ? 'Fechado' : 'Aberto'}
        </button>
      ))}
    </div>
  );
}

export function PreviaDoCardapio({ dados, publicada, logoUrl, capaUrl }: PropriedadesPreviaDoCardapio) {
  const [fechado, setFechado] = useState(false);
  const telefoneRef = useRef<HTMLDivElement>(null);
  const { corMarca, corSobreMarca, corMarcaTexto } = corDaPrevia(dados.corMarca, publicada).tema;
  useEffect(() => {
    if (telefoneRef.current !== null) {
      aplicarTemaRestaurante(
        telefoneRef.current,
        { corMarca, corSobreMarca, corMarcaTexto },
        reportarErroWeb,
      );
    }
  }, [corMarca, corSobreMarca, corMarcaTexto]);
  return (
    <section className={estilos.previa} aria-labelledby="titulo-da-previa">
      <h2 id="titulo-da-previa" className={estilos.tituloDaPrevia}>
        Prévia no celular
      </h2>
      <Alternador fechado={fechado} aoMudar={setFechado} />
      <div ref={telefoneRef} className={estilos.telefone} data-tema="cardapio" inert>
        <AberturaDaMesa
          emQuadro
          nomeDoRestaurante={dados.nome}
          numeroDaMesa={1}
          logoUrl={logoUrl}
          capaUrl={capaUrl}
          frase={dados.frase}
          boasVindas={dados.textos.boasVindas}
          aviso={fechado ? <AvisoDeFechado texto={dados.textos.restauranteFechado} /> : undefined}
        />
      </div>
      <p className={estilos.dica}>
        A prévia acompanha a cor enquanto você digita. Se ela não ficar legível, mostra o tom sugerido.
      </p>
    </section>
  );
}
