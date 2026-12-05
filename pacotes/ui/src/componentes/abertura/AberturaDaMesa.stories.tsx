import type { Meta, StoryObj } from '@storybook/react-vite';
import { MIDIA_DE_EXEMPLO } from '../../storybook/midia.ts';
import { AberturaDaMesa } from './AberturaDaMesa.tsx';
import { AvisoDeFechado } from './AvisoDeFechado.tsx';

const meta = {
  title: 'Cardapio/AberturaDaMesa',
  tags: ['cardapio'],
  component: AberturaDaMesa,
  args: {
    nomeDoRestaurante: 'Brasa e Trigo',
    numeroDaMesa: 12,
    logoUrl: null,
    capaUrl: MIDIA_DE_EXEMPLO.capa,
    frase: 'Cozinha de fogo e pão de fermentação natural',
    boasVindas: 'Peça pelo celular quando quiser.',
  },
} satisfies Meta<typeof AberturaDaMesa>;

export default meta;
type Historia = StoryObj<typeof meta>;

export const ComCapa: Historia = {};
export const SemImagens: Historia = { args: { capaUrl: null, frase: '' } };
export const Fechado: Historia = {
  args: { aviso: <AvisoDeFechado texto="Hoje abrimos mais tarde." proximaAbertura="Abre hoje às 18:00." /> },
};
