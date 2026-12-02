const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;

export const ALFABETO_DO_CODIGO_DE_TV = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const TAMANHO_DO_CODIGO_DE_TV = 8;
export const VALIDADE_DO_CODIGO_DE_TV_MS = 10 * MINUTO;
export const INATIVIDADE_MAXIMA_DA_TELA_TV_MS = 30 * DIA;
export const TAMANHO_MAXIMO_DO_NOME_DA_TELA = 40;

const TROCAS_DO_CROCKFORD: Readonly<Record<string, string>> = { O: '0', I: '1', L: '1' };
const FORMATO_DO_CODIGO = new RegExp(`^[${ALFABETO_DO_CODIGO_DE_TV}]{${String(TAMANHO_DO_CODIGO_DE_TV)}}$`);

export function normalizarCodigoDeTv(digitado: string): string | null {
  const limpo = digitado
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[OIL]/g, (letra) => TROCAS_DO_CROCKFORD[letra] ?? letra);
  return FORMATO_DO_CODIGO.test(limpo) ? limpo : null;
}

export function normalizarNomeDaTela(nome: string): string | null {
  const limpo = nome.trim().replace(/\s+/g, ' ');
  return limpo.length >= 1 && limpo.length <= TAMANHO_MAXIMO_DO_NOME_DA_TELA ? limpo : null;
}

export function expiracaoDoCodigoDeTv(agora: Date): Date {
  return new Date(agora.getTime() + VALIDADE_DO_CODIGO_DE_TV_MS);
}

export function expiracaoDaTelaTv(agora: Date): Date {
  return new Date(agora.getTime() + INATIVIDADE_MAXIMA_DA_TELA_TV_MS);
}
