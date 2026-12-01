import { rotaCom, ROTAS_DA_PLATAFORMA as ROTAS, type RespostaLinkDoConvite } from '@cardapio/contratos';
import { Aviso, Botao, CampoTexto, useToasts } from '@cardapio/ui';
import { useState } from 'react';
import { api } from '../api.ts';

function MostrarLink({ link }: { readonly link: string }) {
  const toasts = useToasts();
  const copiar = () => {
    void navigator.clipboard.writeText(link).then(
      () => {
        toasts.mostrar({ tipo: 'sucesso', texto: 'Link do convite copiado.' });
      },
      () => {
        toasts.mostrar({ tipo: 'erro', texto: 'Não foi possível copiar. Selecione o link e copie.' });
      },
    );
  };
  return (
    <Aviso tipo="aviso" titulo="Link do convite">
      <p>
        Este link aparece só agora, vale por 72 horas e funciona uma vez só. O convite anterior deixou de
        valer. Mande por um canal direto com o dono.
      </p>
      <CampoTexto rotulo="Link do convite" readOnly value={link} />
      <Botao variante="secundario" onClick={copiar}>
        Copiar
      </Botao>
    </Aviso>
  );
}

export function LinkDoConviteReserva({ slug }: { readonly slug: string }) {
  const [link, setLink] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const gerar = () => {
    void api.pedir<RespostaLinkDoConvite>('POST', rotaCom(ROTAS.linkDoConvite, { slug })).then((resposta) => {
      setErro(resposta.ok ? null : resposta.problema.detail);
      setLink(resposta.ok ? resposta.dados.linkDoConvite : null);
    });
  };
  return (
    <>
      <p>Se o e-mail não chegar, gere um link para mandar por outro canal.</p>
      <Botao variante="secundario" onClick={gerar}>
        Copiar link do convite
      </Botao>
      {erro === null ? null : <Aviso tipo="erro">{erro}</Aviso>}
      {link === null ? null : <MostrarLink link={link} />}
    </>
  );
}
