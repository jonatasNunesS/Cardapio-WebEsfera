import type { AcessoDoAdmin } from './repositorio-da-plataforma.ts';

export interface AcessoDeSuporte {
  readonly id: string;
  readonly motivo: string;
  readonly iniciadoEm: Date;
  readonly expiraEm: Date;
  readonly encerradoEm: Date | null;
}

export type InicioDoSuporte =
  | {
      readonly tipo: 'iniciado';
      readonly acesso: AcessoDeSuporte;
      readonly restaurante: string;
      readonly dono: { readonly nome: string; readonly email: string } | null;
    }
  | { readonly tipo: 'ja-ativo'; readonly acesso: AcessoDeSuporte };

export interface PedidoNoSuporte {
  readonly numero: number;
  readonly mesa: number | null;
  readonly situacao: string;
  readonly totalCentavos: number;
  readonly criadoEm: Date;
}

export interface MidiaComFalhaNoSuporte {
  readonly prato: string | null;
  readonly finalidade: string;
  readonly tipo: string;
  readonly motivo: string | null;
  readonly atualizadaEm: Date;
}

export interface LeituraDeSuporte {
  readonly acesso: AcessoDeSuporte;
  readonly dono: { readonly nome: string; readonly email: string } | null;
  readonly pedidos: readonly PedidoNoSuporte[];
  readonly chamadosAbertos: number;
  readonly midiasComFalha: readonly MidiaComFalhaNoSuporte[];
}

export interface NovoAcessoDeSuporte {
  readonly motivo: string;
  readonly iniciadoEm: Date;
  readonly expiraEm: Date;
}

export interface RepositorioDeSuporte {
  iniciar(acesso: AcessoDoAdmin, restauranteId: string, novo: NovoAcessoDeSuporte): Promise<InicioDoSuporte>;
  encerrar(acesso: AcessoDoAdmin, restauranteId: string, agora: Date): Promise<boolean>;
  ler(acesso: AcessoDoAdmin, restauranteId: string, agora: Date): Promise<LeituraDeSuporte | null>;
  revelarEmailDoDono(acesso: AcessoDoAdmin, restauranteId: string, agora: Date): Promise<string | null>;
  listarDoRestaurante(restauranteId: string): Promise<readonly AcessoDeSuporte[]>;
}
