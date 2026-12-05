import type { Relogio } from '../compartilhado/portas/relogio.ts';
import type { EnviadorDeEmail } from '../identidade/portas/enviador-de-email.ts';
import type { FilasDaPlataforma } from './portas/filas-da-plataforma.ts';
import type { RepositorioDaGestao } from './portas/repositorio-da-gestao.ts';
import type { RepositorioDaPlataforma } from './portas/repositorio-da-plataforma.ts';
import type { RepositorioDeSuporte } from './portas/repositorio-de-suporte.ts';

export interface DependenciasDaGestao {
  readonly plataforma: Pick<RepositorioDaPlataforma, 'resolver'>;
  readonly gestao: RepositorioDaGestao;
  readonly suporte: RepositorioDeSuporte;
  readonly filas: FilasDaPlataforma;
  readonly email: EnviadorDeEmail;
  readonly relogio: Relogio;
  readonly urlDoPainel: string;
}
