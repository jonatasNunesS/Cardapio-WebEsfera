import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const HTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(HTML)?.[1] ?? '';
const GENERICO = 'Abrindo o cardápio';

function executar(caminho: string, busca = '') {
  const titulo = { textContent: GENERICO, innerHTML: '' };
  const buscas: string[] = [];
  runInNewContext(SCRIPT, {
    document: { getElementById: (id: string) => (id === 'casca-titulo' ? titulo : null) },
    location: { pathname: caminho, search: busca },
    URLSearchParams,
    fetch: (endereco: string) => {
      buscas.push(endereco);
      return Promise.resolve();
    },
    window: {},
  });
  return { ...titulo, buscas };
}

describe('título da casca no HTML inicial', () => {
  it('escreve o número da mesa da URL', () => {
    expect(executar('/sabor-da-terra/mesa/12').textContent).toBe('Abrindo o cardápio da Mesa 12');
    expect(executar('/sabor-da-terra/mesa/9999/').textContent).toBe('Abrindo o cardápio da Mesa 9999');
  });

  it('pede o cardápio e a mesa antes do JS, com o código da URL codificado', () => {
    expect(executar('/sabor/mesa/12', '?c=a%26b').buscas).toEqual([
      '/api/v1/cardapios/sabor',
      '/api/v1/cardapios/sabor/mesa/12?c=a%26b',
    ]);
  });

  it.each([
    ['link malicioso no lugar do número', '/sabor/mesa/%3Cimg%20src=x%20onerror=alert(1)%3E'],
    ['número com marcação colada', '/sabor/mesa/12%3Cscript%3Ealert(1)%3C/script%3E'],
    ['mais de 4 dígitos', '/sabor/mesa/12345'],
    ['mesa zero', '/sabor/mesa/0'],
    ['sem número', '/sabor/mesa/'],
    ['slug com caractere fora do padrão', '/Sabor%22/mesa/3'],
    ['outra rota', '/qualquer-coisa'],
  ])('%s: mantém o título genérico', (_caso, caminho) => {
    const titulo = executar(caminho);
    expect(titulo.textContent).toBe(GENERICO);
    expect(titulo.innerHTML).toBe('');
    expect(titulo.buscas).toEqual([]);
  });

  it('escreve só com textContent, nunca com innerHTML', () => {
    expect(SCRIPT).toContain('textContent');
    expect(SCRIPT).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  });
});
