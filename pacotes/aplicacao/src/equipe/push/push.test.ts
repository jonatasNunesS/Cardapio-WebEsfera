import { CODIGOS } from '@cardapio/dominio';
import { beforeEach, describe, expect, it } from 'vitest';
import type { FilaDeJobs, PedidoDeJob } from '../../filas/portas/fila-de-jobs.ts';
import { RelogioDeTeste } from '../../testes/dobles.ts';
import type {
  AssinaturaPush,
  AssinaturaPushNova,
  DesfechoDaEntrega,
  EnviadorDePush,
  MensagemPush,
  RepositorioDePush,
} from '../portas/notificacoes-push.ts';
import type { DependenciasDoPush } from './dependencias.ts';
import { entregarPush } from './entregar-push.ts';
import { mensagemDoPush } from './mensagem.ts';
import { prepararPush } from './preparar-push.ts';
import { registrarAssinaturaPush } from './registrar-assinatura-push.ts';
import { removerAssinaturaPush } from './remover-assinatura-push.ts';

const DONO = { restauranteId: 'r1', papel: 'dono' as const, usuarioId: 'u1' };
const GARCOM = { restauranteId: 'r1', papel: 'garcom' as const, usuarioId: 'u2' };
const NOVA: AssinaturaPushNova = { endpoint: 'https://push.exemplo/1', p256dh: 'p', auth: 'a' };

class PushEmMemoria implements RepositorioDePush {
  readonly assinaturas = new Map<string, AssinaturaPush & { restauranteId: string; usuarioId: string }>();
  readonly envios: string[] = [];
  mesaNumero: number | null = 4;

  salvar(acesso: { restauranteId: string }, usuarioId: string, nova: AssinaturaPushNova) {
    const id = `a${String(this.assinaturas.size + 1)}`;
    this.assinaturas.set(id, { ...nova, id, restauranteId: acesso.restauranteId, usuarioId });
    return Promise.resolve();
  }

  remover(_acesso: unknown, endpoint: string) {
    for (const [id, assinatura] of this.assinaturas) {
      if (assinatura.endpoint === endpoint) {
        this.assinaturas.delete(id);
      }
    }
    return Promise.resolve();
  }

  destinos(restauranteId: string) {
    return Promise.resolve({
      mesaNumero: this.mesaNumero,
      assinaturas: [...this.assinaturas.values()].filter((item) => item.restauranteId === restauranteId),
    });
  }

  assinatura(restauranteId: string, id: string) {
    const achada = this.assinaturas.get(id);
    return Promise.resolve(achada?.restauranteId === restauranteId ? achada : null);
  }

  apagar(_restauranteId: string, id: string) {
    this.assinaturas.delete(id);
    return Promise.resolve();
  }

  registrarEnvio(_restauranteId: string, id: string) {
    this.envios.push(id);
    return Promise.resolve();
  }
}

class EnviadorDeTeste implements EnviadorDePush {
  disponivel = true;
  readonly chavePublica = 'chave';
  resposta: DesfechoDaEntrega = 'entregue';
  readonly enviadas: MensagemPush[] = [];

  enviar(_assinatura: AssinaturaPush, mensagem: MensagemPush) {
    this.enviadas.push(mensagem);
    return Promise.resolve(this.resposta);
  }
}

class FilaDeTeste implements FilaDeJobs {
  readonly jobs: PedidoDeJob[] = [];

  enfileirar(pedido: PedidoDeJob) {
    this.jobs.push(pedido);
    return Promise.resolve({ situacao: 'enfileirado' as const, atrasoMs: 0 });
  }
}

let push: PushEmMemoria;
let enviador: EnviadorDeTeste;
let filas: FilaDeTeste;
let dependencias: DependenciasDoPush;

beforeEach(() => {
  push = new PushEmMemoria();
  enviador = new EnviadorDeTeste();
  filas = new FilaDeTeste();
  dependencias = { push, enviador, filas, relogio: new RelogioDeTeste() };
});

const CHAMADO = { tipo: 'ChamadoCriado' as const, carga: { tipo: 'garcom' as const, mesaId: 'm1' } };

describe('mensagens do push', () => {
  it('chamado, conta, pedido novo e pedido cancelado pelo cliente', () => {
    expect(mensagemDoPush(CHAMADO, 4)).toEqual({
      tipo: 'ChamadoCriado',
      titulo: 'Mesa 4 chamou o garçom',
      corpo: 'Toque para abrir a fila.',
      mesaId: 'm1',
      url: '/fila',
    });
    expect(mensagemDoPush({ tipo: 'ChamadoCriado', carga: { tipo: 'conta', mesaId: 'm1' } }, 4).titulo).toBe(
      'Mesa 4 pediu a conta',
    );
    expect(mensagemDoPush({ tipo: 'PedidoCriado', carga: { numero: 12, mesaId: 'm1' } }, 4).titulo).toBe(
      'Pedido 12 da mesa 4',
    );
    expect(mensagemDoPush({ tipo: 'PedidoCancelado', carga: { numero: 12, mesaId: 'm1' } }, 4)).toMatchObject(
      {
        titulo: 'Mesa 4 cancelou o pedido 12',
        corpo: 'Não prepare.',
      },
    );
  });

  it('sem o número da mesa, diz "uma mesa"', () => {
    expect(mensagemDoPush(CHAMADO, null).titulo).toBe('Uma mesa chamou o garçom');
  });
});

describe('assinar e desassinar', () => {
  it('o dono ativa e desativa no aparelho', async () => {
    expect(await registrarAssinaturaPush(dependencias, DONO, NOVA)).toEqual({ ok: true, valor: null });
    expect([...push.assinaturas.values()]).toMatchObject([{ endpoint: NOVA.endpoint, usuarioId: 'u1' }]);

    expect(await removerAssinaturaPush(dependencias, DONO, NOVA.endpoint)).toEqual({ ok: true, valor: null });
    expect(push.assinaturas.size).toBe(0);
  });

  it('recusa quem não gere a fila', async () => {
    const assinada = await registrarAssinaturaPush(dependencias, GARCOM, NOVA);
    const removida = await removerAssinaturaPush(dependencias, GARCOM, NOVA.endpoint);

    expect(assinada.ok || assinada.erro.codigo).toBe(CODIGOS.EQUIPE_ACAO_SEM_PERMISSAO);
    expect(removida.ok || removida.erro.codigo).toBe(CODIGOS.EQUIPE_ACAO_SEM_PERMISSAO);
  });

  it('recusa acesso sem usuário', async () => {
    const assinada = await registrarAssinaturaPush(dependencias, { ...DONO, usuarioId: undefined }, NOVA);

    expect(assinada.ok || assinada.erro.codigo).toBe(CODIGOS.EQUIPE_ACAO_SEM_PERMISSAO);
  });
});

describe('preparar o push', () => {
  it('um job de entrega por aparelho, com id ligado ao evento e à assinatura', async () => {
    await registrarAssinaturaPush(dependencias, DONO, NOVA);
    await registrarAssinaturaPush(dependencias, DONO, { ...NOVA, endpoint: 'https://push.exemplo/2' });

    const total = await prepararPush(dependencias, { eventoId: 'e1', restauranteId: 'r1', evento: CHAMADO });

    expect(total).toBe(2);
    expect(filas.jobs.map((job) => [job.nome, job.idDoJob, job.restauranteId])).toEqual([
      ['entregar-push', 'push-e1-a1', 'r1'],
      ['entregar-push', 'push-e1-a2', 'r1'],
    ]);
    expect(filas.jobs[0]?.dados).toMatchObject({ mensagem: { titulo: 'Mesa 4 chamou o garçom' } });
  });

  it('sem chaves VAPID, não enfileira nada', async () => {
    await registrarAssinaturaPush(dependencias, DONO, NOVA);
    enviador.disponivel = false;

    expect(await prepararPush(dependencias, { eventoId: 'e1', restauranteId: 'r1', evento: CHAMADO })).toBe(
      0,
    );
    expect(filas.jobs).toEqual([]);
  });
});

describe('entregar o push', () => {
  const mensagem = mensagemDoPush(CHAMADO, 4);

  it('entrega e registra o envio', async () => {
    await registrarAssinaturaPush(dependencias, DONO, NOVA);

    expect(await entregarPush(dependencias, { restauranteId: 'r1', assinaturaId: 'a1', mensagem })).toBe(
      'entregue',
    );
    expect(push.envios).toEqual(['a1']);
  });

  it('assinatura expirada (404 ou 410) é apagada', async () => {
    await registrarAssinaturaPush(dependencias, DONO, NOVA);
    enviador.resposta = 'expirada';

    expect(await entregarPush(dependencias, { restauranteId: 'r1', assinaturaId: 'a1', mensagem })).toBe(
      'expirada',
    );
    expect(push.assinaturas.size).toBe(0);
  });

  it('assinatura já apagada ou de outro restaurante não envia', async () => {
    await registrarAssinaturaPush(dependencias, DONO, NOVA);

    expect(await entregarPush(dependencias, { restauranteId: 'r2', assinaturaId: 'a1', mensagem })).toBe(
      'sem-assinatura',
    );
    expect(enviador.enviadas).toEqual([]);
  });

  it('sem chaves VAPID, não envia', async () => {
    enviador.disponivel = false;

    expect(await entregarPush(dependencias, { restauranteId: 'r1', assinaturaId: 'a1', mensagem })).toBe(
      'indisponivel',
    );
  });
});
