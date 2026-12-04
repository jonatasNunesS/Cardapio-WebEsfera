import { criarConfiguracaoVite, previaComCsp } from '@cardapio/config/vite';
import { mergeConfig } from 'vite';

const base = criarConfiguracaoVite('admin', new URL('./package.json', import.meta.url), { porta: 5174 });

export default mergeConfig(base, { preview: previaComCsp(5174) });
