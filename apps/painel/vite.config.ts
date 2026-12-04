import { criarConfiguracaoVite, previaComCsp } from '@cardapio/config/vite';
import { mergeConfig } from 'vite';

const base = criarConfiguracaoVite('painel', new URL('./package.json', import.meta.url), { porta: 5173 });

// O service worker sai como /sw.js na raiz para controlar todo o host: docs/adr/0019-modo-tv-pwa-e-push.md
export default mergeConfig(base, {
  build: {
    rollupOptions: {
      input: { index: 'index.html', sw: 'src/pwa/trabalhador.ts' },
      output: {
        entryFileNames: (trecho: { name: string }) =>
          trecho.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js',
      },
    },
  },
  preview: previaComCsp(5173),
});
