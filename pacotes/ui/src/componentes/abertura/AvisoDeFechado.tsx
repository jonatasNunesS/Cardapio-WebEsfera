import { Aviso } from '../aviso/Aviso.tsx';

export const TEXTO_PADRAO_DE_FECHADO = 'Estamos fechados agora.';

export interface PropriedadesAvisoDeFechado {
  readonly texto: string;
  readonly proximaAbertura?: string | null | undefined;
}

export function AvisoDeFechado({ texto, proximaAbertura = null }: PropriedadesAvisoDeFechado) {
  return (
    <Aviso tipo="informacao">
      {[
        texto === '' ? TEXTO_PADRAO_DE_FECHADO : texto,
        proximaAbertura,
        'Você pode olhar o cardápio; os pedidos abrem com a cozinha.',
      ]
        .filter(Boolean)
        .join(' ')}
    </Aviso>
  );
}
