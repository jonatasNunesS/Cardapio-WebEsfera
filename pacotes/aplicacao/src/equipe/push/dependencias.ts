import type { Relogio } from '../../compartilhado/portas/relogio.ts';
import type { FilaDeJobs } from '../../filas/portas/fila-de-jobs.ts';
import type { EnviadorDePush, RepositorioDePush } from '../portas/notificacoes-push.ts';

export interface DependenciasDoPush {
  readonly push: RepositorioDePush;
  readonly enviador: EnviadorDePush;
  readonly filas: FilaDeJobs;
  readonly relogio: Relogio;
}
