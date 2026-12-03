import type {
  EstadoDaCobranca,
  SituacaoDaAssinatura,
  SituacaoDaCobranca,
  SituacaoDoRestaurante,
} from '@cardapio/dominio';

export interface PlanoOferecido {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly precoCentavos: number;
  readonly limiteMesas: number;
}

export interface AssinaturaGuardada {
  readonly id: string;
  readonly plano: PlanoOferecido;
  readonly mpAssinaturaId: string;
  readonly situacao: SituacaoDaAssinatura;
  readonly initPoint: string;
  readonly pagoAte: Date | null;
  readonly proximaCobrancaEm: Date | null;
}

export interface CobrancaGuardada {
  readonly mpCobrancaId: string;
  readonly mpPagamentoId: string | null;
  readonly valorCentavos: number;
  readonly situacao: SituacaoDaCobranca;
  readonly venceEm: Date;
  readonly pagaEm: Date | null;
}

export interface NovaAssinatura {
  readonly planoId: string;
  readonly mpAssinaturaId: string;
  readonly situacao: SituacaoDaAssinatura;
  readonly initPoint: string;
  readonly proximaCobrancaEm: Date | null;
}

export interface CriacaoEmAberto {
  readonly id: string;
  readonly planoId: string;
  readonly emailDoPagador: string;
  readonly criadaEm: Date;
}

export interface PagoAposCancelamento {
  readonly mpAssinaturaId: string;
  readonly mpCobrancaId: string;
  readonly mpPagamentoId: string | null;
  readonly valorCentavos: number;
  readonly venceEm: Date;
}

export interface EstadoTravado {
  readonly restaurante: EstadoDaCobranca;
  readonly assinatura: AssinaturaGuardada | null;
  readonly cobrancas: readonly CobrancaGuardada[];
  readonly pagosAposCancelamento: readonly string[];
}

export type EventoDeCobranca =
  | {
      readonly tipo: 'AssinaturaAlterada';
      readonly carga: {
        readonly versao: 1;
        readonly assinaturaId: string;
        readonly situacao: SituacaoDaAssinatura;
      };
    }
  | {
      readonly tipo: 'RestauranteSituacaoAlterada';
      readonly carga: {
        readonly versao: 1;
        readonly de: SituacaoDoRestaurante;
        readonly para: SituacaoDoRestaurante;
      };
    };

export interface MudancaDaCobranca {
  readonly assinatura: Pick<AssinaturaGuardada, 'situacao' | 'pagoAte' | 'proximaCobrancaEm'> | null;
  readonly cobrancas: readonly CobrancaGuardada[];
  readonly situacaoDoRestaurante: SituacaoDoRestaurante | null;
  readonly eventos: readonly EventoDeCobranca[];
  readonly pagosAposCancelamento?: readonly PagoAposCancelamento[];
}

export type DesfechoDaAlteracao = 'aplicada' | 'sem-mudanca' | 'assinatura-desconhecida';

export interface AlvoDaAlteracao {
  readonly restauranteId: string;
  readonly mpAssinaturaId: string | null;
}

export interface RepositorioDeAssinaturas {
  listarPlanos(): Promise<readonly PlanoOferecido[]>;
  assinaturaAtual(restauranteId: string): Promise<AssinaturaGuardada | null>;
  idsNoProvedor(restauranteId: string, limite: number): Promise<readonly string[]>;
  historico(restauranteId: string): Promise<readonly CobrancaGuardada[]>;
  estadoDaCobranca(restauranteId: string): Promise<EstadoDaCobranca>;
  iniciarCriacao(
    restauranteId: string,
    criacao: { readonly planoId: string; readonly emailDoPagador: string },
    agora: Date,
  ): Promise<{ readonly criacaoId: string } | 'em-andamento'>;
  guardarNova(restauranteId: string, nova: NovaAssinatura, criacaoId?: string): Promise<AssinaturaGuardada>;
  criacoesEmAberto(restauranteId: string): Promise<readonly CriacaoEmAberto[]>;
  abandonarCriacao(restauranteId: string, criacaoId: string, agora: Date): Promise<void>;
  alterarComTrava(
    alvo: AlvoDaAlteracao,
    decidir: (estado: EstadoTravado) => MudancaDaCobranca | null,
  ): Promise<DesfechoDaAlteracao>;
}
