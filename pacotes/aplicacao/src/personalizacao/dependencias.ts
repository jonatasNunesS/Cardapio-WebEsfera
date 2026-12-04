import type { EnderecosDeMidia } from '../midia/publicacao.ts';
import type { RepositorioDePersonalizacao } from './portas/repositorio-de-personalizacao.ts';

export interface DependenciasDaPersonalizacao {
  readonly personalizacoes: RepositorioDePersonalizacao;
  readonly enderecos: EnderecosDeMidia;
}
