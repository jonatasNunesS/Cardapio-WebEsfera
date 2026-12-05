export interface JobComFalha {
  readonly fila: string;
  readonly id: string;
  readonly nome: string;
  readonly tentativas: number;
  readonly falhouEm: Date | null;
  readonly motivo: string;
}

export type SituacaoDoJob = 'com-falha' | 'nao-encontrado' | 'nao-falhou';

export interface FilasDaPlataforma {
  listarFalhas(): Promise<readonly JobComFalha[]>;
  conferir(fila: string, id: string): Promise<SituacaoDoJob>;
  reprocessar(fila: string, id: string): Promise<SituacaoDoJob>;
}
