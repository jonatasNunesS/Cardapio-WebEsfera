import { CODIGOS } from '@cardapio/dominio';
import { beforeEach, describe, expect, it } from 'vitest';
import { RelogioDeTeste, SegredosDeTeste, TentativasEmMemoria } from '../../testes/dobles.ts';
import type {
  CodigoDeTvNovo,
  FilaDaTv,
  RepositorioDeTelasTv,
  TelaTv,
} from '../portas/repositorio-de-telas-tv.ts';
import type { DependenciasDasTelasTv } from './dependencias.ts';
import { gerarCodigoDeTv } from './gerar-codigo-de-tv.ts';
import { listarTelasDeTv } from './listar-telas-de-tv.ts';
import { obterFilaDaTv } from './obter-fila-da-tv.ts';
import { parearTv } from './parear-tv.ts';
import { revogarTelaDeTv } from './revogar-tela-de-tv.ts';
import { validarSessaoDeTv } from './validar-sessao-de-tv.ts';

const DONO = { restauranteId: 'r1', papel: 'dono' as const, usuarioId: 'u1' };
const GARCOM = { restauranteId: 'r1', papel: 'garcom' as const, usuarioId: 'u2' };
const MINUTO = 60_000;

interface Sessao {
  restauranteId: string;
  expiraEm: Date;
  revogada: boolean;
}

class TelasEmMemoria implements RepositorioDeTelasTv {
  readonly codigos = new Map<string, CodigoDeTvNovo & { restauranteId: string; usado: boolean }>();
  readonly sessoes = new Map<string, Sessao>();

  criarCodigo(acesso: { restauranteId: string }, codigo: CodigoDeTvNovo) {
    this.codigos.set(codigo.hashCodigo, { ...codigo, restauranteId: acesso.restauranteId, usado: false });
    return Promise.resolve();
  }

  parear(hashCodigo: string, hashSessao: string, agora: Date, expiraEm: Date) {
    const codigo = this.codigos.get(hashCodigo);
    if (codigo === undefined || codigo.usado || codigo.expiraEm <= agora) {
      return Promise.resolve(false);
    }
    codigo.usado = true;
    this.sessoes.set(hashSessao, { restauranteId: codigo.restauranteId, expiraEm, revogada: false });
    return Promise.resolve(true);
  }

  usarSessao(hashSessao: string, agora: Date, expiraEm: Date) {
    const sessao = this.sessoes.get(hashSessao);
    if (sessao === undefined || sessao.revogada || sessao.expiraEm <= agora) {
      return Promise.resolve(null);
    }
    sessao.expiraEm = expiraEm;
    return Promise.resolve(sessao.restauranteId);
  }

  listar(): Promise<readonly TelaTv[]> {
    return Promise.resolve([{ id: 't1', nome: 'Cozinha', criadaEm: new Date(0), ultimoUsoEm: new Date(0) }]);
  }

  revogar(_acesso: unknown, telaId: string) {
    const sessao = this.sessoes.get(telaId);
    if (sessao === undefined || sessao.revogada) {
      return Promise.resolve(false);
    }
    sessao.revogada = true;
    return Promise.resolve(true);
  }

  readonly filasLidas: string[] = [];

  fila(restauranteId: string): Promise<FilaDaTv> {
    this.filasLidas.push(restauranteId);
    return Promise.resolve({ pedidos: [], chamados: [] });
  }
}

class CodigosEmSequencia {
  private proximo = 0;
  codigo() {
    this.proximo += 1;
    return `ABCD000${String(this.proximo)}`;
  }
}

let telas: TelasEmMemoria;
let relogio: RelogioDeTeste;
let tentativas: TentativasEmMemoria;
let dependencias: DependenciasDasTelasTv;

beforeEach(() => {
  telas = new TelasEmMemoria();
  relogio = new RelogioDeTeste();
  tentativas = new TentativasEmMemoria();
  dependencias = {
    telas,
    codigos: new CodigosEmSequencia(),
    segredos: new SegredosDeTeste(),
    tentativas,
    relogio,
  };
});

async function codigoNovo(): Promise<string> {
  const gerado = await gerarCodigoDeTv(dependencias, DONO, 'TV da cozinha');
  if (!gerado.ok) {
    throw new Error('o código deveria ter sido gerado');
  }
  return gerado.valor.codigo;
}

describe('gerar código de TV', () => {
  it('guarda só o hash, com o nome normalizado, válido por 10 minutos', async () => {
    const gerado = await gerarCodigoDeTv(dependencias, DONO, '  TV   da cozinha ');

    expect(gerado).toEqual({
      ok: true,
      valor: { codigo: 'ABCD0001', expiraEm: new Date(relogio.agora().getTime() + 10 * MINUTO) },
    });
    expect([...telas.codigos.values()]).toMatchObject([
      { hashCodigo: 'resumo(ABCD0001)', nome: 'TV da cozinha', criadoPor: 'u1', restauranteId: 'r1' },
    ]);
  });

  it('recusa quem não é dono nem gerente', async () => {
    const gerado = await gerarCodigoDeTv(dependencias, GARCOM, 'TV');

    expect(gerado.ok || gerado.erro.codigo).toBe(CODIGOS.EQUIPE_ACAO_SEM_PERMISSAO);
    expect(telas.codigos.size).toBe(0);
  });

  it('recusa nome vazio', async () => {
    const gerado = await gerarCodigoDeTv(dependencias, DONO, '   ');

    expect(gerado.ok || gerado.erro.codigo).toBe(CODIGOS.TV_PAREAR_NOME_INVALIDO);
  });
});

describe('parear TV', () => {
  it('troca o código por uma sessão, aceitando o código digitado com hífen e minúsculas', async () => {
    await codigoNovo();

    const pareada = await parearTv(dependencias, { codigo: 'abcd-0001', ip: '10.0.0.1' });

    expect(pareada).toEqual({ ok: true, valor: { token: 'token-1' } });
    expect(telas.sessoes.get('resumo(token-1)')?.restauranteId).toBe('r1');
  });

  it('o código funciona uma vez só', async () => {
    const codigo = await codigoNovo();
    await parearTv(dependencias, { codigo, ip: '10.0.0.1' });

    const segunda = await parearTv(dependencias, { codigo, ip: '10.0.0.1' });

    expect(segunda.ok || segunda.erro.codigo).toBe(CODIGOS.TV_PAREAR_CODIGO_INVALIDO);
  });

  it('código vencido depois de 10 minutos', async () => {
    const codigo = await codigoNovo();
    relogio.avancar(10 * MINUTO);

    const pareada = await parearTv(dependencias, { codigo, ip: '10.0.0.1' });

    expect(pareada.ok || pareada.erro.codigo).toBe(CODIGOS.TV_PAREAR_CODIGO_INVALIDO);
  });

  it('código fora do formato conta como falha sem consultar o banco', async () => {
    const pareada = await parearTv(dependencias, { codigo: 'xyz', ip: '10.0.0.1' });

    expect(pareada.ok || pareada.erro.codigo).toBe(CODIGOS.TV_PAREAR_CODIGO_INVALIDO);
    expect(tentativas.falhasDe('painel', 'resumo(pareamento_tv:10.0.0.1)')).toBe(1);
  });

  it('depois de 10 falhas do mesmo IP, bloqueia até com o código certo, e outro IP segue livre', async () => {
    const codigo = await codigoNovo();
    for (let falha = 0; falha < 11; falha += 1) {
      await parearTv(dependencias, { codigo: 'ZZZZZZZZ', ip: '10.0.0.1' });
    }

    const bloqueada = await parearTv(dependencias, { codigo, ip: '10.0.0.1' });
    const outroIp = await parearTv(dependencias, { codigo, ip: '10.0.0.2' });

    expect(bloqueada.ok || bloqueada.erro).toMatchObject({
      codigo: CODIGOS.TV_PAREAR_BLOQUEADO,
      detalhes: { tenteDeNovoEm: expect.any(String) as string },
    });
    expect(outroIp.ok).toBe(true);
  });

  it('acerto zera as falhas do IP', async () => {
    const codigo = await codigoNovo();
    await parearTv(dependencias, { codigo: 'ZZZZZZZZ', ip: '10.0.0.1' });

    await parearTv(dependencias, { codigo, ip: '10.0.0.1' });

    expect(tentativas.falhasDe('painel', 'resumo(pareamento_tv:10.0.0.1)')).toBe(0);
  });
});

describe('sessão de TV', () => {
  it('valida pelo hash do token e devolve o restaurante da sessão', async () => {
    const codigo = await codigoNovo();
    const pareada = await parearTv(dependencias, { codigo, ip: '10.0.0.1' });
    const token = pareada.ok ? pareada.valor.token : '';

    expect(await validarSessaoDeTv(dependencias, token)).toEqual({
      ok: true,
      valor: { restauranteId: 'r1' },
    });
  });

  it('token desconhecido não vale', async () => {
    const validada = await validarSessaoDeTv(dependencias, 'outro');

    expect(validada.ok || validada.erro.codigo).toBe(CODIGOS.TV_SESSAO_VALIDAR_INVALIDA);
  });

  it('revogada não vale mais', async () => {
    const codigo = await codigoNovo();
    await parearTv(dependencias, { codigo, ip: '10.0.0.1' });

    expect(await revogarTelaDeTv(dependencias, DONO, 'resumo(token-1)')).toEqual({ ok: true, valor: null });
    const validada = await validarSessaoDeTv(dependencias, 'token-1');

    expect(validada.ok || validada.erro.codigo).toBe(CODIGOS.TV_SESSAO_VALIDAR_INVALIDA);
  });
});

describe('listar e revogar telas', () => {
  it('lista para o dono', async () => {
    expect(await listarTelasDeTv(dependencias, DONO)).toMatchObject({ ok: true, valor: [{ id: 't1' }] });
  });

  it('recusa listar e revogar para quem não gere a fila', async () => {
    const listada = await listarTelasDeTv(dependencias, GARCOM);
    const revogada = await revogarTelaDeTv(dependencias, GARCOM, 't1');

    expect(listada.ok || listada.erro.codigo).toBe(CODIGOS.EQUIPE_ACAO_SEM_PERMISSAO);
    expect(revogada.ok || revogada.erro.codigo).toBe(CODIGOS.EQUIPE_ACAO_SEM_PERMISSAO);
  });

  it('revogar uma tela que não existe', async () => {
    const revogada = await revogarTelaDeTv(dependencias, DONO, 'nenhuma');

    expect(revogada.ok || revogada.erro.codigo).toBe(CODIGOS.TV_REVOGAR_NAO_ENCONTRADA);
  });
});

describe('fila da TV', () => {
  it('lê a fila do restaurante da sessão', async () => {
    expect(await obterFilaDaTv(dependencias, 'r1')).toEqual({ pedidos: [], chamados: [] });
    expect(telas.filasLidas).toEqual(['r1']);
  });
});
