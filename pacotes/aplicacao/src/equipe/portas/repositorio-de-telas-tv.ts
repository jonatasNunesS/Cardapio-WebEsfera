import type { SituacaoDoChamado, SituacaoDoPedido, TipoDeChamado } from '@cardapio/dominio';
import type { AcessoAoRestaurante } from '../../compartilhado/acesso.ts';

export interface CodigoDeTvNovo {
  readonly hashCodigo: string;
  readonly nome: string;
  readonly criadoPor: string;
  readonly criadoEm: Date;
  readonly expiraEm: Date;
}

export interface TelaTv {
  readonly id: string;
  readonly nome: string;
  readonly criadaEm: Date;
  readonly ultimoUsoEm: Date;
}

export interface PedidoNaTv {
  readonly id: string;
  readonly numero: number;
  readonly mesaNumero: number;
  readonly situacao: SituacaoDoPedido;
  readonly criadoEm: Date;
  readonly itens: readonly {
    readonly nome: string;
    readonly quantidade: number;
    readonly observacao: string;
  }[];
}

export interface ChamadoNaTv {
  readonly id: string;
  readonly tipo: TipoDeChamado;
  readonly mesaNumero: number;
  readonly situacao: SituacaoDoChamado;
  readonly criadoEm: Date;
}

export interface FilaDaTv {
  readonly pedidos: readonly PedidoNaTv[];
  readonly chamados: readonly ChamadoNaTv[];
}

export interface RepositorioDeTelasTv {
  criarCodigo(acesso: AcessoAoRestaurante, codigo: CodigoDeTvNovo): Promise<void>;
  parear(hashCodigo: string, hashSessao: string, agora: Date, expiraEm: Date): Promise<boolean>;
  usarSessao(hashSessao: string, agora: Date, expiraEm: Date): Promise<string | null>;
  listar(acesso: AcessoAoRestaurante, agora: Date): Promise<readonly TelaTv[]>;
  revogar(acesso: AcessoAoRestaurante, telaId: string, agora: Date): Promise<boolean>;
  fila(restauranteId: string, agora: Date): Promise<FilaDaTv>;
}

export interface GeradorDeCodigoDeTv {
  codigo(): string;
}
