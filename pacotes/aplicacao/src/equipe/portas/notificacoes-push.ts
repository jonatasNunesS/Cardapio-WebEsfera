import type { AcessoAoRestaurante } from '../../compartilhado/acesso.ts';

export interface AssinaturaPushNova {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

export interface AssinaturaPush extends AssinaturaPushNova {
  readonly id: string;
}

export interface MensagemPush {
  readonly tipo: 'ChamadoCriado' | 'PedidoCriado' | 'PedidoCancelado';
  readonly titulo: string;
  readonly corpo: string;
  readonly mesaId: string;
  readonly url: string;
}

export interface DestinosDoPush {
  readonly mesaNumero: number | null;
  readonly assinaturas: readonly AssinaturaPush[];
}

export interface RepositorioDePush {
  salvar(
    acesso: AcessoAoRestaurante,
    usuarioId: string,
    assinatura: AssinaturaPushNova,
    agora: Date,
  ): Promise<void>;
  remover(acesso: AcessoAoRestaurante, endpoint: string): Promise<void>;
  destinos(restauranteId: string, mesaId: string): Promise<DestinosDoPush>;
  assinatura(restauranteId: string, assinaturaId: string): Promise<AssinaturaPush | null>;
  apagar(restauranteId: string, assinaturaId: string): Promise<void>;
  registrarEnvio(restauranteId: string, assinaturaId: string, agora: Date): Promise<void>;
}

export type DesfechoDaEntrega = 'entregue' | 'expirada';

export interface EnviadorDePush {
  readonly disponivel: boolean;
  readonly chavePublica: string | null;
  enviar(assinatura: AssinaturaPush, mensagem: MensagemPush): Promise<DesfechoDaEntrega>;
}
