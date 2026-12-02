import type { AcessoAoRestaurante } from '@cardapio/aplicacao';
import { sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AcessoAoBanco } from '../banco.ts';
import { criarRepositorioDePush } from '../equipe/repositorio-de-push.ts';
import { abrirBanco, criarRestauranteDeTeste } from './apoio.ts';
import { criarUsuarioDeFabrica } from './fabricas/index.ts';

let banco: AcessoAoBanco;
let push: ReturnType<typeof criarRepositorioDePush>;

beforeAll(() => {
  banco = abrirBanco('api', {}, 5);
  push = criarRepositorioDePush(banco);
});

afterAll(async () => {
  await banco.encerrar();
});

async function cenario() {
  const { id } = await criarRestauranteDeTeste(banco);
  const mesaId = uuidv7();
  const usuarioId = await banco.comRestaurante(id, async (transacao) => {
    await transacao.execute(sql`INSERT INTO mesas (restaurante_id, id, numero, codigo)
      VALUES (${id}, ${mesaId}, 9, ${uuidv7().replaceAll('-', '').slice(0, 22)})`);
    return criarUsuarioDeFabrica(transacao);
  });
  const acesso: AcessoAoRestaurante = { restauranteId: id, papel: 'dono', usuarioId };
  return { acesso, mesaId, usuarioId };
}

const nova = (sufixo: string) => ({ endpoint: `https://push.exemplo/${sufixo}`, p256dh: 'p', auth: 'a' });

describe('assinaturas de push no Postgres', () => {
  it('salvar o mesmo endpoint de novo atualiza as chaves sem duplicar', async () => {
    const { acesso, mesaId, usuarioId } = await cenario();
    const sufixo = uuidv7();
    await push.salvar(acesso, usuarioId, nova(sufixo), new Date());
    await push.salvar(acesso, usuarioId, { ...nova(sufixo), auth: 'b' }, new Date());

    const destinos = await push.destinos(acesso.restauranteId, mesaId);

    expect(destinos.mesaNumero).toBe(9);
    expect(destinos.assinaturas).toEqual([
      expect.objectContaining({ endpoint: nova(sufixo).endpoint, auth: 'b' }),
    ]);
  });

  it('o mesmo aparelho em dois restaurantes fica separado, e um não vê o outro', async () => {
    const a = await cenario();
    const b = await cenario();
    const sufixo = uuidv7();
    await push.salvar(a.acesso, a.usuarioId, nova(sufixo), new Date());
    await push.salvar(b.acesso, b.usuarioId, nova(sufixo), new Date());
    const [deA] = (await push.destinos(a.acesso.restauranteId, a.mesaId)).assinaturas;

    expect(await push.assinatura(b.acesso.restauranteId, deA?.id ?? '')).toBeNull();
    expect((await push.destinos(b.acesso.restauranteId, a.mesaId)).mesaNumero).toBeNull();
    await push.apagar(b.acesso.restauranteId, deA?.id ?? '');
    expect(await push.assinatura(a.acesso.restauranteId, deA?.id ?? '')).not.toBeNull();
  });

  it('remover pelo endpoint e apagar pelo id', async () => {
    const { acesso, mesaId, usuarioId } = await cenario();
    await push.salvar(acesso, usuarioId, nova('um'), new Date());
    await push.salvar(acesso, usuarioId, nova('dois'), new Date());
    const [primeira] = (await push.destinos(acesso.restauranteId, mesaId)).assinaturas;

    await push.remover(acesso, nova('dois').endpoint);
    await push.registrarEnvio(acesso.restauranteId, primeira?.id ?? '', new Date());
    expect((await push.destinos(acesso.restauranteId, mesaId)).assinaturas).toHaveLength(1);
    await push.apagar(acesso.restauranteId, primeira?.id ?? '');
    expect((await push.destinos(acesso.restauranteId, mesaId)).assinaturas).toEqual([]);
  });
});
