import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { rotaCom, ROTAS_DA_MESA_PUBLICA, ROTAS_DO_CARDAPIO_PUBLICO } from '@cardapio/contratos/publico';
import { describe, expect, it } from 'vitest';

const HTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(HTML)?.[1] ?? '';
const GENERICO = 'Abrindo o cardápio';
const CODIGO = 'Ab3_-xY9Ab3_-xY9Ab3_-x';

function executar(caminho: string, busca = `?c=${CODIGO}`) {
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

  it('pede o cardápio e a mesa antes do JS, com o código validado', () => {
    expect(executar('/sabor/mesa/12').buscas).toEqual([
      '/api/v1/cardapios/sabor',
      `/api/v1/cardapios/sabor/mesa/12?c=${CODIGO}`,
    ]);
  });

  it('as rotas pedidas são as rotas públicas da API, como o carregador as monta', () => {
    const [cardapio, mesa] = executar('/sabor-da-terra/mesa/7').buscas;
    expect(cardapio).toBe(rotaCom(ROTAS_DO_CARDAPIO_PUBLICO.cardapio, { slug: 'sabor-da-terra' }));
    expect(mesa).toBe(
      `${rotaCom(ROTAS_DA_MESA_PUBLICA.abrir, { slug: 'sabor-da-terra', numero: '7' })}?c=${encodeURIComponent(CODIGO)}`,
    );
  });

  it.each([
    ['sem código', ''],
    ['código curto', '?c=abc'],
    ['código com 23 caracteres', `?c=${CODIGO}x`],
    ['código com caractere fora do base64url', `?c=${CODIGO.slice(0, 21)}%2B`],
    ['código com marcação', '?c=%3Cscript%3Ealert(1)%3C%2Fscript%3E'],
  ])('%s: não dispara nenhuma busca', (_caso, busca) => {
    expect(executar('/sabor/mesa/12', busca).buscas).toEqual([]);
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
