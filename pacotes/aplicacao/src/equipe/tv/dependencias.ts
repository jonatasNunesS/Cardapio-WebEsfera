import type { Relogio } from '../../compartilhado/portas/relogio.ts';
import type { GeradorDeSegredos } from '../../identidade/portas/gerador-de-segredos.ts';
import type { RegistroDeTentativas } from '../../identidade/portas/registro-de-tentativas.ts';
import type { GeradorDeCodigoDeTv, RepositorioDeTelasTv } from '../portas/repositorio-de-telas-tv.ts';

export interface DependenciasDasTelasTv {
  readonly telas: RepositorioDeTelasTv;
  readonly codigos: GeradorDeCodigoDeTv;
  readonly segredos: GeradorDeSegredos;
  readonly tentativas: RegistroDeTentativas;
  readonly relogio: Relogio;
}
