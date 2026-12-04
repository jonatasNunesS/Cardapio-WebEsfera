import type { Meta, StoryObj } from '@storybook/react-vite';
import { Icone } from '../icone/Icone.tsx';
import { MIDIA_DE_EXEMPLO } from '../../storybook/midia.ts';
import { CabecalhoDoCardapio, classeDaAcaoDoCabecalho } from './CabecalhoDoCardapio.tsx';

const meta = {
  title: 'Cardapio/CabecalhoDoCardapio',
  tags: ['cardapio'],
  component: CabecalhoDoCardapio,
  args: {
    nomeDoRestaurante: 'Brasa e Trigo',
    numeroDaMesa: 12,
    logoUrl: MIDIA_DE_EXEMPLO.capa,
    children: (
      <a className={classeDaAcaoDoCabecalho} href="#busca">
        <Icone nome="buscar" tamanho={16} />
        Buscar prato ou ingrediente
      </a>
    ),
  },
} satisfies Meta<typeof CabecalhoDoCardapio>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const ComLogo: Historia = {};
export const SemLogo: Historia = { args: { logoUrl: null } };
