import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

type Sharp = (entrada: Buffer) => { resize(lado: number): { png(): { toBuffer(): Promise<Buffer> } } };

const doPacote = (pacote: string) =>
  createRequire(new URL(`../pacotes/${pacote}/package.json`, import.meta.url));
const sharp = doPacote('infraestrutura')('sharp') as Sharp;
const { Bell } = doPacote('ui')('lucide-react') as { Bell: unknown };
const { createElement } = doPacote('ui')('react') as {
  createElement: (tipo: unknown, props: object) => unknown;
};
const { renderToStaticMarkup } = doPacote('ui')('react-dom/server') as {
  renderToStaticMarkup: (elemento: unknown) => string;
};

const TAMANHOS = [192, 512] as const;
const DESTINO = new URL('../apps/painel/public/icones/', import.meta.url);

function corDoTema(tema: string, variavel: string): string {
  const tokens = readFileSync(new URL('../pacotes/ui/src/tokens.css', import.meta.url), 'utf8');
  const bloco = new RegExp(`\\[data-tema='${tema}'\\]\\s*\\{([^}]*)\\}`).exec(tokens)?.[1] ?? '';
  const cor = new RegExp(`${variavel}:\\s*([^;]+);`).exec(bloco)?.[1]?.trim();
  if (cor === undefined) {
    throw new Error(`token ${variavel} ausente no tema ${tema}`);
  }
  return cor;
}

function svgDoIcone(): string {
  const fundo = corDoTema('painel', '--cor-marca');
  const traco = corDoTema('painel', '--cor-sobre-marca');
  const sino = renderToStaticMarkup(
    createElement(Bell, { color: traco, size: 320, strokeWidth: 1.75, x: 96, y: 96 }),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="${fundo}"/>${sino}</svg>`;
}

const svg = Buffer.from(svgDoIcone());
for (const lado of TAMANHOS) {
  writeFileSync(
    new URL(`painel-${String(lado)}.png`, DESTINO),
    await sharp(svg).resize(lado).png().toBuffer(),
  );
}
