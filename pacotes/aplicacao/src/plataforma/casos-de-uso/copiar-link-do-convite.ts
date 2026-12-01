import { Resultado, type ErroDeNegocio } from '@cardapio/dominio';
import { novoConvite } from '../convite.ts';
import type { DependenciasDaPlataforma } from '../dependencias.ts';
import { RESTAURANTE_NAO_ENCONTRADO } from '../falhas.ts';
import type { AcessoDoAdmin } from '../portas/repositorio-da-plataforma.ts';

// Reserva ao e-mail: um convite novo, que invalida o anterior, com o link mostrado uma vez ao admin.
export async function copiarLinkDoConvite(
  dependencias: DependenciasDaPlataforma,
  acesso: AcessoDoAdmin,
  slug: string,
): Promise<Resultado<{ readonly linkDoConvite: string }, ErroDeNegocio>> {
  const restauranteId = await dependencias.plataforma.resolver(acesso, slug);
  if (restauranteId === null) {
    return Resultado.falha(RESTAURANTE_NAO_ENCONTRADO);
  }
  const agora = dependencias.relogio.agora();
  const { convite, link } = novoConvite(dependencias, agora, 'link');
  const dono = await dependencias.plataforma.gerarConvite(acesso, restauranteId, convite, agora);
  return dono === null ? Resultado.falha(RESTAURANTE_NAO_ENCONTRADO) : Resultado.ok({ linkDoConvite: link });
}
