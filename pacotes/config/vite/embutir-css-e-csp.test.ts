import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';
import { embutirCssECsp, politicaDeConteudo } from './embutir-css-e-csp.ts';

const HTML = `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <title>Teste</title>
  </head>
  <body>
    <h1 id="t">Abrindo</h1>
    <script>
      document.getElementById('t').textContent = 'ok';
    </script>
    <script type="module" src="./entrada.js"></script>
  </body>
</html>`;

async function construir(): Promise<string> {
  const raiz = mkdtempSync(path.join(tmpdir(), 'embutir-'));
  writeFileSync(path.join(raiz, 'index.html'), HTML);
  writeFileSync(path.join(raiz, 'estilo.css'), 'h1 { color: red; }');
  writeFileSync(path.join(raiz, 'entrada.js'), "import './estilo.css';\ndocument.title = 'x';\n");
  try {
    const saida = (await build({
      root: raiz,
      logLevel: 'silent',
      configFile: false,
      plugins: [embutirCssECsp()],
      build: { write: false },
    })) as Rolldown.RolldownOutput;
    const html = saida.output.find((item) => item.fileName === 'index.html');
    return html?.type === 'asset' ? String(html.source) : '';
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
}

const cspDe = (html: string) => /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1];

describe('embutir CSS e gerar a CSP pelo hash', () => {
  it('troca o link do CSS por <style> e a CSP bate com os hashes do que ficou embutido', async () => {
    const html = await construir();

    expect(html).not.toMatch(/<link rel="stylesheet"/);
    expect(html).toMatch(/<style>h1\{color:red;?\}<\/style>/);
    const semMeta = html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
    expect(cspDe(html)).toBe(politicaDeConteudo(semMeta));
    expect(cspDe(html)).toMatch(/script-src 'self' 'sha256-[A-Za-z0-9+/=]+'; style-src 'self' 'sha256-/);
  });

  it('nunca usa unsafe-inline', async () => {
    expect(cspDe(await construir())).not.toMatch(/unsafe-inline/);
  });

  it('um script embutido alterado deixa de bater com a CSP', async () => {
    const html = await construir();
    const adulterado = html.replace("textContent = 'ok'", "textContent = 'outro'");
    expect(politicaDeConteudo(adulterado)).not.toBe(cspDe(html));
  });
});
