import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, inject, it } from 'vitest';
import { zerarSegundoFatorPorUrl } from '../admin/zerar-segundo-fator.ts';
import { consultarComoAdmin, sufixoUnico } from './apoio.ts';

const HASH_ANTIGO = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$YW50aWdv';
const HASH_NOVO = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$bm92bw';

async function adminComSegundoFator() {
  const email = `ops-${sufixoUnico()}@webesfera.com.br`;
  const [admin] = await consultarComoAdmin<{ id: string }>(
    `INSERT INTO administradores (nome, email, hash_senha, papel, segredo_totp_cifrado, ultimo_passo_totp,
                                  troca_de_senha_obrigatoria)
     VALUES ('Ops', $1, $2, 'dono_plataforma', 'cifrado', 99, false) RETURNING id`,
    [email, HASH_ANTIGO],
  );
  const id = admin?.id ?? '';
  await consultarComoAdmin(
    'INSERT INTO codigos_recuperacao_admin (administrador_id, hash_codigo) VALUES ($1, $2)',
    [id, createHash('sha256').update(email).digest('hex')],
  );
  await consultarComoAdmin(
    `INSERT INTO sessoes (hash_id, publico, administrador_id, nivel, criada_em, ultimo_uso_em, expira_em)
     VALUES ($1, 'admin', $2, 'completa', now(), now(), now() + interval '1 hour')`,
    [createHash('sha256').update(randomBytes(32)).digest('hex'), id],
  );
  return { id, email };
}

const PEDIDO = { hashSenha: HASH_NOVO, motivo: 'Perdeu o celular e os códigos', executadoPor: 'Jonatas' };

describe('zerar o segundo fator de um admin (script de emergência)', () => {
  it('zera o TOTP, troca a senha, apaga os códigos, revoga as sessões e grava a auditoria', async () => {
    const { id, email } = await adminComSegundoFator();

    expect(
      await zerarSegundoFatorPorUrl(inject('bancoDeTeste').urlMigracao, {
        ...PEDIDO,
        email: ` ${email.toUpperCase()} `,
      }),
    ).toBe('zerado');

    const [admin] = await consultarComoAdmin(
      `SELECT segredo_totp_cifrado AS segredo, ultimo_passo_totp AS passo, troca_de_senha_obrigatoria AS troca,
              hash_senha AS hash FROM administradores WHERE id = $1`,
      [id],
    );
    expect(admin).toEqual({ segredo: null, passo: '0', troca: true, hash: HASH_NOVO });
    expect(
      await consultarComoAdmin('SELECT 1 FROM codigos_recuperacao_admin WHERE administrador_id = $1', [id]),
    ).toEqual([]);
    expect(
      await consultarComoAdmin('SELECT 1 FROM sessoes WHERE administrador_id = $1 AND revogada_em IS NULL', [
        id,
      ]),
    ).toEqual([]);
    expect(
      await consultarComoAdmin(
        `SELECT restaurante_id, autor_tipo, acao, motivo, depois FROM auditoria
          WHERE entidade = 'administrador' AND entidade_id = $1`,
        [id],
      ),
    ).toEqual([
      {
        restaurante_id: null,
        autor_tipo: 'sistema',
        acao: 'admin.segundo_fator.zerar',
        motivo: PEDIDO.motivo,
        depois: { executadoPor: 'Jonatas' },
      },
    ]);
  });

  it('e-mail desconhecido não muda nada', async () => {
    expect(
      await zerarSegundoFatorPorUrl(inject('bancoDeTeste').urlMigracao, {
        ...PEDIDO,
        email: 'ninguem@webesfera.com.br',
      }),
    ).toBe('nao_encontrado');
  });

  it('sem motivo ou responsável, o banco recusa e nada muda', async () => {
    const { id, email } = await adminComSegundoFator();
    await expect(
      zerarSegundoFatorPorUrl(inject('bancoDeTeste').urlMigracao, { ...PEDIDO, email, motivo: ' ' }),
    ).rejects.toThrow();
    const [admin] = await consultarComoAdmin<{ segredo: string | null }>(
      'SELECT segredo_totp_cifrado AS segredo FROM administradores WHERE id = $1',
      [id],
    );
    expect(admin?.segredo).toBe('cifrado');
  });

  it('a credencial da API não executa a função', async () => {
    const { email } = await adminComSegundoFator();
    await expect(
      zerarSegundoFatorPorUrl(inject('bancoDeTeste').urlApi, { ...PEDIDO, email }),
    ).rejects.toThrow();
  });
});
