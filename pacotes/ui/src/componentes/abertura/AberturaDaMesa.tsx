import type { ReactNode } from 'react';
import { Botao } from '../botao/Botao.tsx';
import estilos from './AberturaDaMesa.module.css';

export interface PropriedadesAberturaDaMesa {
  readonly nomeDoRestaurante: string;
  readonly numeroDaMesa: number;
  readonly logoUrl: string | null;
  readonly capaUrl: string | null;
  readonly frase: string;
  readonly boasVindas: string;
  readonly aoContinuar?: () => void;
  readonly aviso?: ReactNode;
  readonly emQuadro?: boolean;
}

function Titulo({ emQuadro, children }: { readonly emQuadro: boolean; readonly children: ReactNode }) {
  return emQuadro ? <p className={estilos.mesa}>{children}</p> : <h1 className={estilos.mesa}>{children}</h1>;
}

export function AberturaDaMesa(propriedades: PropriedadesAberturaDaMesa) {
  const { nomeDoRestaurante, logoUrl, capaUrl, frase, boasVindas, emQuadro = false } = propriedades;
  const Raiz = emQuadro ? 'div' : 'main';
  return (
    <Raiz className={[estilos.abertura, emQuadro ? estilos.emQuadro : ''].join(' ').trim()}>
      {capaUrl !== null && <img className={estilos.capa} src={capaUrl} alt="" fetchPriority="high" />}
      <div className={estilos.conteudo}>
        {logoUrl !== null && (
          <img className={estilos.logo} src={logoUrl} alt={`Logo de ${nomeDoRestaurante}`} />
        )}
        <p className={estilos.restaurante}>{nomeDoRestaurante}</p>
        {frase !== '' && <p className={estilos.frase}>{frase}</p>}
        <Titulo emQuadro={emQuadro}>Você está na Mesa {propriedades.numeroDaMesa}</Titulo>
        {propriedades.aviso}
        {boasVindas !== '' && <p className={estilos.texto}>{boasVindas}</p>}
        <p className={estilos.texto}>Sem app e sem cadastro.</p>
        <Botao larguraTotal onClick={propriedades.aoContinuar}>
          Ver cardápio
        </Botao>
        <p className={estilos.nota}>Não é a sua mesa? Escaneie o QR Code da mesa em que você está.</p>
      </div>
    </Raiz>
  );
}
