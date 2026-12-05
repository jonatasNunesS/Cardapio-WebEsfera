import type { SituacaoDoRestaurante } from '@cardapio/dominio';
import type { AcessoDoAdmin } from './repositorio-da-plataforma.ts';

export interface RegistroDaAuditoria {
  readonly acao: string;
  readonly motivo: string | null;
  readonly autor: 'administrador' | 'usuario' | 'sistema' | 'cliente';
  readonly criadoEm: Date;
}

export interface DetalheDoRestaurante {
  readonly nome: string;
  readonly slug: string;
  readonly situacao: SituacaoDoRestaurante;
  readonly suspenso: boolean;
  readonly testeTerminaEm: Date;
  readonly criadoEm: Date;
  readonly uso: {
    readonly mesasAtivas: number;
    readonly pratosPublicados: number;
    readonly pedidos30Dias: number;
    readonly midiasComFalha: number;
  };
  readonly slugsAnteriores: readonly { readonly slug: string; readonly criadoEm: Date }[];
  readonly suporteAte: Date | null;
  readonly auditoria: readonly RegistroDaAuditoria[];
}

export interface TrocaDeSlug {
  readonly slugNovo: string;
  readonly motivo: string;
}

export type DesfechoDaTrocaDeSlug = 'trocado' | 'igual' | 'ocupado';

export interface CobrancaDaPlataforma {
  readonly restaurante: string;
  readonly slug: string;
  readonly situacao: string;
  readonly valorCentavos: number;
  readonly venceEm: Date;
  readonly pagaEm: Date | null;
}

export interface AcaoDaPlataforma {
  readonly acao: 'job.reprocessar';
  readonly entidade: string;
  readonly depois: Readonly<Record<string, string>>;
  readonly motivo: string;
}

export interface RepositorioDaGestao {
  detalhe(acesso: AcessoDoAdmin, restauranteId: string, agora: Date): Promise<DetalheDoRestaurante | null>;
  trocarSlug(
    acesso: AcessoDoAdmin,
    restauranteId: string,
    troca: TrocaDeSlug,
    agora: Date,
  ): Promise<DesfechoDaTrocaDeSlug>;
  cobrancas(acesso: AcessoDoAdmin): Promise<readonly CobrancaDaPlataforma[]>;
  auditarPlataforma(acesso: AcessoDoAdmin, acao: AcaoDaPlataforma): Promise<boolean>;
}
