import { z } from 'zod';
import { NOMES_DAS_FILAS } from '../filas/jobs.ts';

export const ROTAS_DA_GESTAO = {
  restaurante: '/api/v1/admin/restaurantes/:slug',
  trocaDeSlug: '/api/v1/admin/restaurantes/:slug/troca-de-slug',
  suporte: '/api/v1/admin/restaurantes/:slug/suporte',
  emailDoDono: '/api/v1/admin/restaurantes/:slug/suporte/email-do-dono',
  cobrancas: '/api/v1/admin/cobrancas',
  falhas: '/api/v1/admin/falhas',
  reprocessamento: '/api/v1/admin/falhas/:fila/:jobId/reprocessamento',
} as const;

export const ROTAS_DO_SUPORTE_NO_PAINEL = {
  acessos: '/api/v1/suporte/acessos',
} as const;

export const esquemaTrocaDeSlug = z.strictObject({
  slugNovo: z.string().max(240),
  confirmacao: z.string().max(240),
  motivo: z.string().max(2000),
});

export const esquemaJobDoAdmin = z.strictObject({
  fila: z.enum(NOMES_DAS_FILAS),
  jobId: z.string().min(1).max(200),
});

export interface RespostaDetalheDoRestaurante {
  readonly nome: string;
  readonly slug: string;
  readonly situacao: string;
  readonly diasDeTeste: number | null;
  readonly criadoEm: string;
  readonly uso: {
    readonly mesasAtivas: number;
    readonly pratosPublicados: number;
    readonly pedidos30Dias: number;
    readonly midiasComFalha: number;
  };
  readonly slugsAnteriores: readonly { readonly slug: string; readonly criadoEm: string }[];
  readonly suporteAte: string | null;
  readonly auditoria: readonly {
    readonly acao: string;
    readonly motivo: string | null;
    readonly autor: string;
    readonly criadoEm: string;
  }[];
}

export interface RespostaTrocaDeSlug {
  readonly slug: string;
}

export interface AcessoDeSuporteApi {
  readonly motivo: string;
  readonly iniciadoEm: string;
  readonly expiraEm: string;
  readonly encerradoEm: string | null;
}

export interface RespostaLeituraDeSuporte {
  readonly acesso: AcessoDeSuporteApi;
  readonly dono: { readonly nome: string; readonly email: string } | null;
  readonly pedidos: readonly {
    readonly numero: number;
    readonly mesa: number | null;
    readonly situacao: string;
    readonly totalCentavos: number;
    readonly criadoEm: string;
  }[];
  readonly chamadosAbertos: number;
  readonly midiasComFalha: readonly {
    readonly prato: string | null;
    readonly finalidade: string;
    readonly tipo: string;
    readonly motivo: string | null;
    readonly atualizadaEm: string;
  }[];
}

export interface RespostaEmailDoDono {
  readonly email: string;
}

export interface RespostaCobrancasDaPlataforma {
  readonly cobrancas: readonly {
    readonly restaurante: string;
    readonly slug: string;
    readonly situacao: string;
    readonly valorCentavos: number;
    readonly venceEm: string;
    readonly pagaEm: string | null;
  }[];
}

export interface RespostaJobsComFalha {
  readonly jobs: readonly {
    readonly fila: string;
    readonly id: string;
    readonly nome: string;
    readonly tentativas: number;
    readonly falhouEm: string | null;
    readonly motivo: string;
  }[];
}

export interface RespostaAcessosDeSuporte {
  readonly acessos: readonly AcessoDeSuporteApi[];
}
