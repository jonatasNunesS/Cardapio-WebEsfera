import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AberturaDaMesa } from './AberturaDaMesa.tsx';
import { AvisoDeFechado } from './AvisoDeFechado.tsx';
import { CabecalhoDoCardapio } from './CabecalhoDoCardapio.tsx';

const BASE = {
  nomeDoRestaurante: 'Brasa e Trigo',
  numeroDaMesa: 7,
  logoUrl: null,
  capaUrl: null,
  frase: '',
  boasVindas: '',
};

describe('AberturaDaMesa', () => {
  it('mostra nome, mesa e chama aoContinuar', async () => {
    const aoContinuar = vi.fn();
    render(<AberturaDaMesa {...BASE} aoContinuar={aoContinuar} />);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Você está na Mesa 7');
    expect(screen.getByText('Brasa e Trigo')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Ver cardápio' }));
    expect(aoContinuar).toHaveBeenCalledOnce();
  });

  it('capa decorativa com prioridade alta e logo com texto alternativo; sem imagem, nada', () => {
    const { container, rerender } = render(
      <AberturaDaMesa
        {...BASE}
        capaUrl="https://midia.exemplo/capa.webp"
        logoUrl="https://midia.exemplo/logo.webp"
      />,
    );
    const [capa, logo] = container.querySelectorAll('img');
    expect(capa?.getAttribute('alt')).toBe('');
    expect(capa?.getAttribute('fetchpriority')).toBe('high');
    expect(logo?.getAttribute('alt')).toBe('Logo de Brasa e Trigo');

    rerender(<AberturaDaMesa {...BASE} />);
    expect(container.querySelectorAll('img')).toHaveLength(0);
  });

  it('frase e boas-vindas vazias não deixam parágrafo vazio', () => {
    const { container } = render(<AberturaDaMesa {...BASE} />);
    expect([...container.querySelectorAll('p')].every((p) => p.textContent !== '')).toBe(true);
  });
});

describe('AberturaDaMesa em quadro (prévia do painel)', () => {
  it('não cria main nem h1, para não disputar com a página do painel', () => {
    const { container } = render(<AberturaDaMesa {...BASE} emQuadro aviso={<span>Fechado</span>} />);
    expect(container.querySelector('main')).toBeNull();
    expect(container.querySelector('h1')).toBeNull();
    expect(screen.getByText('Você está na Mesa 7')).toBeTruthy();
    expect(screen.getByText('Fechado')).toBeTruthy();
  });
});

describe('AvisoDeFechado', () => {
  it('usa o texto do restaurante e a próxima abertura', () => {
    render(<AvisoDeFechado texto="Voltamos já." proximaAbertura="Abre hoje às 18:00." />);
    expect(screen.getByRole('status').textContent).toBe(
      'Voltamos já. Abre hoje às 18:00. Você pode olhar o cardápio; os pedidos abrem com a cozinha.',
    );
  });

  it('sem texto, usa o padrão; sem horário, omite', () => {
    render(<AvisoDeFechado texto="" />);
    expect(screen.getByRole('status').textContent).toBe(
      'Estamos fechados agora. Você pode olhar o cardápio; os pedidos abrem com a cozinha.',
    );
  });
});

describe('CabecalhoDoCardapio', () => {
  it('mostra nome, mesa e as ações recebidas', () => {
    render(
      <CabecalhoDoCardapio nomeDoRestaurante="Brasa" numeroDaMesa={3} logoUrl={null}>
        <a href="#busca">Buscar</a>
      </CabecalhoDoCardapio>,
    );
    expect(screen.getByRole('banner').textContent).toBe('BrasaMesa 3Buscar');
  });
});
