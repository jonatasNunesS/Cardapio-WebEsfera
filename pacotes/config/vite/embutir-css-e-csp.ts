import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

export interface OpcoesDeEmbutir {
  readonly fontesParaPrecarregar?: RegExp;
}

interface Ativo {
  readonly type: string;
  readonly source?: string | Uint8Array;
}

const LINK_DE_CSS = /<link rel="stylesheet"[^>]*? href="\/(assets\/[^"]+\.css)"[^>]*>/g;
const SCRIPT_EMBUTIDO = /<script>([\s\S]*?)<\/script>/g;
const ESTILO_EMBUTIDO = /<style>([\s\S]*?)<\/style>/g;

const hash = (conteudo: string) =>
  `'sha256-${createHash('sha256').update(conteudo, 'utf8').digest('base64')}'`;

const hashesDe = (html: string, padrao: RegExp) =>
  [...html.matchAll(padrao)].map((achado) => hash(achado[1] ?? ''));

export function politicaDeConteudo(html: string): string {
  return [
    `script-src 'self' ${hashesDe(html, SCRIPT_EMBUTIDO).join(' ')}`.trim(),
    `style-src 'self' ${hashesDe(html, ESTILO_EMBUTIDO).join(' ')}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
  ].join('; ');
}

function textoDoAtivo(ativo: Ativo | undefined): string | null {
  if (ativo?.type !== 'asset' || ativo.source === undefined) {
    return null;
  }
  return typeof ativo.source === 'string' ? ativo.source : new TextDecoder().decode(ativo.source);
}

function embutirCss(html: string, bundle: Readonly<Record<string, Ativo>>): string {
  return html.replace(LINK_DE_CSS, (link, nome: string) => {
    const css = textoDoAtivo(bundle[nome]);
    return css === null ? link : `<style>${css.trim()}</style>`;
  });
}

function precarregarFontes(html: string, bundle: Readonly<Record<string, Ativo>>, padrao: RegExp): string {
  const links = Object.keys(bundle)
    .filter((nome) => nome.endsWith('.woff2') && padrao.test(nome))
    .map((nome) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/${nome}">`)
    .join('');
  return html.replace('</title>', `</title>${links}`);
}

// CSP por hash, não por nonce: o cardápio é estático. docs/adr/0013-cardapio-do-cliente.md
export function embutirCssECsp(opcoes: OpcoesDeEmbutir = {}): Plugin {
  return {
    name: 'cardapio:embutir-css-e-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, contexto) {
        const bundle = (contexto.bundle ?? {}) as Readonly<Record<string, Ativo>>;
        let saida = embutirCss(html, bundle);
        if (opcoes.fontesParaPrecarregar !== undefined) {
          saida = precarregarFontes(saida, bundle, opcoes.fontesParaPrecarregar);
        }
        const meta = `<meta http-equiv="Content-Security-Policy" content="${politicaDeConteudo(saida)}" />`;
        return saida.replace(/<meta charset="UTF-8" \/>/, (charset) => `${charset}\n    ${meta}`);
      },
    },
  };
}
