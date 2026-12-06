import { Client } from 'pg';

export interface PedidoDeZerarSegundoFator {
  readonly email: string;
  readonly hashSenha: string;
  readonly motivo: string;
  readonly executadoPor: string;
}

export async function zerarSegundoFatorPorUrl(
  url: string,
  pedido: PedidoDeZerarSegundoFator,
): Promise<'zerado' | 'nao_encontrado'> {
  const cliente = new Client({
    connectionString: url,
    application_name: 'cardapio-admin-zerar-segundo-fator',
  });
  await cliente.connect();
  try {
    await cliente.query('SET ROLE cardapio_dono');
    const { rows } = await cliente.query<{ id: string | null }>(
      'SELECT app.zerar_segundo_fator_admin($1, $2, $3, $4, now()) AS id',
      [pedido.email, pedido.hashSenha, pedido.motivo, pedido.executadoPor],
    );
    return rows[0]?.id == null ? 'nao_encontrado' : 'zerado';
  } finally {
    await cliente.end();
  }
}
