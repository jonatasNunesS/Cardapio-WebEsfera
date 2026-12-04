import type { ReactNode } from 'react';
import estilos from './CabecalhoDoCardapio.module.css';

export const classeDaAcaoDoCabecalho = estilos.acao;

export interface PropriedadesCabecalhoDoCardapio {
  readonly nomeDoRestaurante: string;
  readonly numeroDaMesa: number;
  readonly logoUrl: string | null;
  readonly children?: ReactNode;
}

export function CabecalhoDoCardapio(propriedades: PropriedadesCabecalhoDoCardapio) {
  const { logoUrl } = propriedades;
  return (
    <header className={estilos.cabecalho}>
      <div className={estilos.identidade}>
        {logoUrl !== null && <img className={estilos.logo} src={logoUrl} alt="" width={40} height={40} />}
        <div>
          <p className={estilos.nomeDoRestaurante}>{propriedades.nomeDoRestaurante}</p>
          <p className={estilos.mesa}>Mesa {propriedades.numeroDaMesa}</p>
        </div>
      </div>
      {propriedades.children}
    </header>
  );
}
