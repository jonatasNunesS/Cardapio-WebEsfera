import type { DependenciasDaPlataforma } from './dependencias.ts';
import type { CanalDoConvite, ConviteNovo } from './portas/repositorio-da-plataforma.ts';

export const VALIDADE_DO_CONVITE_MS = 72 * 3600_000;

export function novoConvite(
  dependencias: DependenciasDaPlataforma,
  agora: Date,
  canal: CanalDoConvite = 'email',
) {
  const token = dependencias.segredos.token();
  const convite: ConviteNovo = {
    hashToken: dependencias.segredos.resumo(token),
    expiraEm: new Date(agora.getTime() + VALIDADE_DO_CONVITE_MS),
    canal,
  };
  const link = `${dependencias.urlDoConvite}#token=${encodeURIComponent(token)}`;
  return { convite, link };
}

export function enviarConvite(
  dependencias: DependenciasDaPlataforma,
  destino: { readonly nome: string; readonly email: string; readonly link: string },
): Promise<void> {
  return dependencias.email.enviar({
    para: destino.email,
    assunto: 'Seu acesso ao Cardápio WebEsfera',
    texto: [
      `Olá! O restaurante ${destino.nome} já está no Cardápio WebEsfera.`,
      'Crie a sua senha pelo link abaixo. Ele vale por 72 horas e funciona uma vez só.',
      '',
      destino.link,
      '',
      'Se você não esperava este e-mail, ignore-o.',
    ].join('\n'),
  });
}
