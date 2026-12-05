import { CODIGOS, ErroAplicacao } from '@cardapio/dominio';
import { beforeEach, describe, expect, it } from 'vitest';
import { INICIO, RelogioDeTeste } from '../../testes/dobles.ts';
import type { EnviadorDeEmail, MensagemDeEmail } from '../../identidade/portas/enviador-de-email.ts';
import type { DependenciasDaGestao } from '../gestao.ts';
import type { FilasDaPlataforma, JobComFalha, SituacaoDoJob } from '../portas/filas-da-plataforma.ts';
import type {
  AcaoDaPlataforma,
  DesfechoDaTrocaDeSlug,
  DetalheDoRestaurante,
  RepositorioDaGestao,
  TrocaDeSlug,
} from '../portas/repositorio-da-gestao.ts';
import type {
  AcessoDeSuporte,
  NovoAcessoDeSuporte,
  RepositorioDeSuporte,
} from '../portas/repositorio-de-suporte.ts';
import { encerrarSuporte } from './encerrar-suporte.ts';
import { iniciarSuporte } from './iniciar-suporte.ts';
import { lerSuporte } from './ler-suporte.ts';
import { listarAcessosDeSuporte } from './listar-acessos-de-suporte.ts';
import { listarCobrancas } from './listar-cobrancas.ts';
import { listarJobsComFalha } from './listar-jobs-com-falha.ts';
import { reprocessarJob } from './reprocessar-job.ts';
import { revelarEmailDoDono } from './revelar-email-do-dono.ts';
import { trocarSlug } from './trocar-slug.ts';
import { verRestaurante } from './ver-restaurante.ts';

const ADMIN = { administradorId: 'a1', hashSessao: 'resumo' };
const DONO = { nome: 'Ana', email: 'ana.dono@brasa.com.br' };

const DETALHE: DetalheDoRestaurante = {
  nome: 'Brasa',
  slug: 'brasa',
  situacao: 'ativo',
  suspenso: false,
  testeTerminaEm: INICIO,
  criadoEm: INICIO,
  uso: { mesasAtivas: 3, pratosPublicados: 10, pedidos30Dias: 40, midiasComFalha: 1 },
  slugsAnteriores: [],
  suporteAte: null,
  auditoria: [],
};

class GestaoEmMemoria implements RepositorioDaGestao {
  desfecho: DesfechoDaTrocaDeSlug = 'trocado';
  aceitaAuditoria = true;
  readonly trocas: TrocaDeSlug[] = [];
  readonly acoes: AcaoDaPlataforma[] = [];

  detalhe() {
    return Promise.resolve(DETALHE);
  }

  trocarSlug(_a: unknown, _r: string, troca: TrocaDeSlug) {
    this.trocas.push(troca);
    return Promise.resolve(this.desfecho);
  }

  cobrancas() {
    return Promise.resolve([
      {
        restaurante: 'Brasa',
        slug: 'brasa',
        situacao: 'paga',
        valorCentavos: 9900,
        venceEm: INICIO,
        pagaEm: INICIO,
      },
    ]);
  }

  auditarPlataforma(_a: unknown, acao: AcaoDaPlataforma) {
    if (this.aceitaAuditoria) {
      this.acoes.push(acao);
    }
    return Promise.resolve(this.aceitaAuditoria);
  }
}

class SuporteEmMemoria implements RepositorioDeSuporte {
  ativo: AcessoDeSuporte | null = null;
  dono: typeof DONO | null = DONO;
  readonly revelados: string[] = [];

  iniciar(_a: unknown, _r: string, novo: NovoAcessoDeSuporte) {
    if (this.ativo !== null) {
      return Promise.resolve({ tipo: 'ja-ativo' as const, acesso: this.ativo });
    }
    this.ativo = { id: 's1', ...novo, encerradoEm: null };
    return Promise.resolve({
      tipo: 'iniciado' as const,
      acesso: this.ativo,
      restaurante: 'Brasa',
      dono: this.dono,
    });
  }

  encerrar() {
    const havia = this.ativo !== null;
    this.ativo = null;
    return Promise.resolve(havia);
  }

  ler() {
    return Promise.resolve(
      this.ativo === null
        ? null
        : { acesso: this.ativo, dono: this.dono, pedidos: [], chamadosAbertos: 0, midiasComFalha: [] },
    );
  }

  revelarEmailDoDono(_a: unknown, restauranteId: string) {
    if (this.ativo === null || this.dono === null) {
      return Promise.resolve(null);
    }
    this.revelados.push(restauranteId);
    return Promise.resolve(this.dono.email);
  }

  listarDoRestaurante() {
    return Promise.resolve(this.ativo === null ? [] : [this.ativo]);
  }
}

class FilasEmMemoria implements FilasDaPlataforma {
  situacao: SituacaoDoJob = 'com-falha';
  aoReprocessar: SituacaoDoJob = 'com-falha';
  readonly reprocessados: string[] = [];

  listarFalhas(): Promise<readonly JobComFalha[]> {
    return Promise.resolve([
      {
        fila: 'midia',
        id: '7',
        nome: 'processar-midia',
        tentativas: 3,
        falhouEm: INICIO,
        motivo: 'tempo esgotado',
      },
    ]);
  }

  conferir() {
    return Promise.resolve(this.situacao);
  }

  reprocessar(fila: string, id: string) {
    this.reprocessados.push(`${fila}:${id}`);
    return Promise.resolve(this.aoReprocessar);
  }
}

class CaixaDeTeste implements EnviadorDeEmail {
  readonly enviados: MensagemDeEmail[] = [];

  enviar(mensagem: MensagemDeEmail) {
    this.enviados.push(mensagem);
    return Promise.resolve();
  }
}

let gestao: GestaoEmMemoria;
let suporte: SuporteEmMemoria;
let filas: FilasEmMemoria;
let caixa: CaixaDeTeste;
let dependencias: DependenciasDaGestao;

beforeEach(() => {
  gestao = new GestaoEmMemoria();
  suporte = new SuporteEmMemoria();
  filas = new FilasEmMemoria();
  caixa = new CaixaDeTeste();
  dependencias = {
    plataforma: { resolver: (_a, slug) => Promise.resolve(slug === 'brasa' ? 'r1' : null) },
    gestao,
    suporte,
    filas,
    email: caixa,
    relogio: new RelogioDeTeste(),
    urlDoPainel: 'https://painel.exemplo',
  };
});

const codigo = (resultado: { ok: boolean; erro?: { codigo: string } }) =>
  resultado.ok ? null : resultado.erro?.codigo;

describe('detalhe e cobranças', () => {
  it('mostra o detalhe de um restaurante e recusa slug desconhecido', async () => {
    expect(await verRestaurante(dependencias, ADMIN, 'brasa')).toEqual({
      ok: true,
      valor: { ...DETALHE, situacaoExibida: 'ativo', diasDeTeste: null },
    });
    expect(codigo(await verRestaurante(dependencias, ADMIN, 'outro'))).toBe(
      CODIGOS.PLATAFORMA_ACAO_NAO_ENCONTRADO,
    );
  });

  it('lista as cobranças de todos os restaurantes', async () => {
    expect(await listarCobrancas(dependencias, ADMIN)).toHaveLength(1);
  });
});

describe('troca de slug', () => {
  const PEDIDO = {
    slug: 'brasa',
    slugNovo: 'Brasa-Nova',
    confirmacao: 'brasa-nova',
    motivo: 'Mudou de nome',
  };

  it('troca com confirmação e motivo, em minúsculas', async () => {
    expect(await trocarSlug(dependencias, ADMIN, PEDIDO)).toEqual({
      ok: true,
      valor: { slug: 'brasa-nova' },
    });
    expect(gestao.trocas).toEqual([{ slugNovo: 'brasa-nova', motivo: 'Mudou de nome' }]);
  });

  it.each([
    [{ slugNovo: 'com espaço', confirmacao: 'com espaço' }, CODIGOS.PLATAFORMA_CRIAR_SLUG_INVALIDO],
    [{ confirmacao: 'brasa-nov' }, CODIGOS.PLATAFORMA_TROCAR_SLUG_SEM_CONFIRMACAO],
    [{ motivo: 'x' }, CODIGOS.PLATAFORMA_ACAO_MOTIVO_INVALIDO],
    [{ slug: 'outro' }, CODIGOS.PLATAFORMA_ACAO_NAO_ENCONTRADO],
  ])('recusa %o sem chamar o banco', async (mudanca, esperado) => {
    expect(codigo(await trocarSlug(dependencias, ADMIN, { ...PEDIDO, ...mudanca }))).toBe(esperado);
    expect(gestao.trocas).toEqual([]);
  });

  it.each([
    ['igual', CODIGOS.PLATAFORMA_TROCAR_SLUG_IGUAL],
    ['ocupado', CODIGOS.PLATAFORMA_TROCAR_SLUG_OCUPADO],
  ] as const)('desfecho %s vira falha de negócio', async (desfecho, esperado) => {
    gestao.desfecho = desfecho;
    expect(codigo(await trocarSlug(dependencias, ADMIN, PEDIDO))).toBe(esperado);
  });
});

describe('acesso de suporte', () => {
  it('abre por 30 minutos e avisa o dono por e-mail com o motivo', async () => {
    const aberto = await iniciarSuporte(dependencias, ADMIN, { slug: 'brasa', motivo: 'Dono pediu ajuda' });

    expect(aberto.ok && aberto.valor.expiraEm.getTime() - aberto.valor.iniciadoEm.getTime()).toBe(1_800_000);
    expect(caixa.enviados).toHaveLength(1);
    expect(caixa.enviados[0]).toMatchObject({
      para: DONO.email,
      assunto: 'Acesso de suporte ao seu restaurante',
    });
    expect(caixa.enviados[0]?.texto).toContain('Motivo: Dono pediu ajuda');
    expect(caixa.enviados[0]?.texto).toContain('https://painel.exemplo/suporte');
  });

  it('um segundo pedido com acesso ativo devolve o mesmo, sem novo e-mail', async () => {
    await iniciarSuporte(dependencias, ADMIN, { slug: 'brasa', motivo: 'Dono pediu ajuda' });
    const segundo = await iniciarSuporte(dependencias, ADMIN, { slug: 'brasa', motivo: 'De novo' });
    expect(segundo.ok && segundo.valor.id).toBe('s1');
    expect(caixa.enviados).toHaveLength(1);
  });

  it('sem dono vinculado, abre sem e-mail', async () => {
    suporte.dono = null;
    expect((await iniciarSuporte(dependencias, ADMIN, { slug: 'brasa', motivo: 'Conferir' })).ok).toBe(true);
    expect(caixa.enviados).toEqual([]);
  });

  it('recusa motivo curto e slug desconhecido', async () => {
    expect(codigo(await iniciarSuporte(dependencias, ADMIN, { slug: 'brasa', motivo: 'a' }))).toBe(
      CODIGOS.PLATAFORMA_ACAO_MOTIVO_INVALIDO,
    );
    expect(codigo(await iniciarSuporte(dependencias, ADMIN, { slug: 'outro', motivo: 'Conferir' }))).toBe(
      CODIGOS.PLATAFORMA_ACAO_NAO_ENCONTRADO,
    );
    expect(suporte.ativo).toBeNull();
  });

  it('lê com o e-mail do dono mascarado; revelar devolve o e-mail completo', async () => {
    await iniciarSuporte(dependencias, ADMIN, { slug: 'brasa', motivo: 'Conferir' });
    const lido = await lerSuporte(dependencias, ADMIN, 'brasa');
    expect(lido.ok && lido.valor.dono).toEqual({ nome: 'Ana', email: 'an***@brasa.com.br' });
    expect(await revelarEmailDoDono(dependencias, ADMIN, 'brasa')).toEqual({
      ok: true,
      valor: { email: DONO.email },
    });
    expect(suporte.revelados).toEqual(['r1']);
  });

  it('sem acesso ativo, ler, revelar e encerrar falham', async () => {
    for (const resultado of [
      await lerSuporte(dependencias, ADMIN, 'brasa'),
      await revelarEmailDoDono(dependencias, ADMIN, 'brasa'),
      await encerrarSuporte(dependencias, ADMIN, 'brasa'),
    ]) {
      expect(codigo(resultado)).toBe(CODIGOS.PLATAFORMA_SUPORTE_SEM_ACESSO);
    }
  });

  it('slug desconhecido em ler, revelar e encerrar', async () => {
    for (const resultado of [
      await lerSuporte(dependencias, ADMIN, 'outro'),
      await revelarEmailDoDono(dependencias, ADMIN, 'outro'),
      await encerrarSuporte(dependencias, ADMIN, 'outro'),
    ]) {
      expect(codigo(resultado)).toBe(CODIGOS.PLATAFORMA_ACAO_NAO_ENCONTRADO);
    }
  });

  it('encerrar fecha o acesso', async () => {
    await iniciarSuporte(dependencias, ADMIN, { slug: 'brasa', motivo: 'Conferir' });
    expect(await encerrarSuporte(dependencias, ADMIN, 'brasa')).toEqual({ ok: true, valor: null });
    expect(suporte.ativo).toBeNull();
  });

  it('no painel, dono e gerente veem os acessos; garçom não', async () => {
    await iniciarSuporte(dependencias, ADMIN, { slug: 'brasa', motivo: 'Conferir' });
    const doDono = await listarAcessosDeSuporte(dependencias, { restauranteId: 'r1', papel: 'dono' });
    expect(doDono.ok && doDono.valor).toHaveLength(1);
    expect((await listarAcessosDeSuporte(dependencias, { restauranteId: 'r1', papel: 'gerente' })).ok).toBe(
      true,
    );
    expect(codigo(await listarAcessosDeSuporte(dependencias, { restauranteId: 'r1', papel: 'garcom' }))).toBe(
      CODIGOS.SUPORTE_CONSULTAR_SEM_PERMISSAO,
    );
  });
});

describe('jobs com falha', () => {
  const PEDIDO = { fila: 'midia', jobId: '7', motivo: 'Arquivo corrigido' };

  it('lista as falhas', async () => {
    expect(await listarJobsComFalha(dependencias)).toHaveLength(1);
  });

  it('grava a auditoria e só depois devolve o job à fila', async () => {
    expect(await reprocessarJob(dependencias, ADMIN, PEDIDO)).toEqual({ ok: true, valor: null });
    expect(gestao.acoes).toEqual([
      {
        acao: 'job.reprocessar',
        entidade: 'job',
        depois: { fila: 'midia', jobId: '7' },
        motivo: 'Arquivo corrigido',
      },
    ]);
    expect(filas.reprocessados).toEqual(['midia:7']);
  });

  it.each([
    ['nao-encontrado', CODIGOS.PLATAFORMA_REPROCESSAR_NAO_ENCONTRADO],
    ['nao-falhou', CODIGOS.PLATAFORMA_REPROCESSAR_NAO_FALHOU],
  ] as const)('job %s não grava auditoria nem reprocessa', async (situacao, esperado) => {
    filas.situacao = situacao;
    expect(codigo(await reprocessarJob(dependencias, ADMIN, PEDIDO))).toBe(esperado);
    expect(gestao.acoes).toEqual([]);
    expect(filas.reprocessados).toEqual([]);
  });

  it('motivo curto é recusado antes de consultar a fila', async () => {
    expect(codigo(await reprocessarJob(dependencias, ADMIN, { ...PEDIDO, motivo: '' }))).toBe(
      CODIGOS.PLATAFORMA_ACAO_MOTIVO_INVALIDO,
    );
    expect(filas.reprocessados).toEqual([]);
  });

  it('sem auditoria aceita (sessão sem permissão), não reprocessa', async () => {
    gestao.aceitaAuditoria = false;
    expect(codigo(await reprocessarJob(dependencias, ADMIN, PEDIDO))).toBe(
      CODIGOS.PLATAFORMA_ACAO_SEM_PERMISSAO,
    );
    expect(filas.reprocessados).toEqual([]);
  });

  it('a fila recusar depois da auditoria é erro inesperado', async () => {
    filas.aoReprocessar = 'nao-falhou';
    await expect(reprocessarJob(dependencias, ADMIN, PEDIDO)).rejects.toBeInstanceOf(ErroAplicacao);
  });
});
