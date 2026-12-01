import { Aviso } from '@cardapio/ui';

export function ConviteEnviado({ para }: { readonly para: string | null }) {
  if (para === null) {
    return null;
  }
  return (
    <Aviso tipo="sucesso" titulo="Convite enviado">
      <p>
        Mandamos o convite para {para}. O link vale por 72 horas e funciona uma vez só; um convite novo
        invalida o anterior.
      </p>
    </Aviso>
  );
}
