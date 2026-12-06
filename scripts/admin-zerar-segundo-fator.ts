import { parseArgs } from 'node:util';
import { criarCofreArgon2, zerarSegundoFatorPorUrl } from '../pacotes/infraestrutura/src/index.ts';
import { gerarSenhaTemporaria } from './admin-criar.ts';
import { urlDeMigracao } from './banco-migrar.ts';

const USO =
  'Uso: pnpm admin:zerar-segundo-fator --email pessoa@webesfera.com.br --motivo "Perdeu o celular" --responsavel "Nome"';

export interface PedidoDeEmergencia {
  readonly email: string;
  readonly motivo: string;
  readonly executadoPor: string;
}

export function lerArgumentos(argumentos: readonly string[]): PedidoDeEmergencia {
  const { values } = parseArgs({
    args: [...argumentos],
    options: { email: { type: 'string' }, motivo: { type: 'string' }, responsavel: { type: 'string' } },
    strict: true,
  });
  const email = values.email?.trim().toLowerCase() ?? '';
  const motivo = values.motivo?.trim() ?? '';
  const executadoPor = values.responsavel?.trim() ?? '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || motivo.length < 3 || executadoPor.length < 2) {
    throw new Error(USO);
  }
  return { email, motivo, executadoPor };
}

async function executar(): Promise<void> {
  const pedido = lerArgumentos(process.argv.slice(2));
  const senha = gerarSenhaTemporaria();
  const situacao = await zerarSegundoFatorPorUrl(urlDeMigracao(process.env), {
    ...pedido,
    hashSenha: await criarCofreArgon2().resumir(senha),
  });
  if (situacao === 'nao_encontrado') {
    console.log(`Nenhum administrador ativo com o e-mail ${pedido.email}. Nada foi alterado.`);
    return;
  }
  console.log(`Segundo fator zerado para ${pedido.email}. A auditoria registrou o motivo e o responsável.`);
  console.log(`Senha temporária (aparece só agora): ${senha}`);
  console.log('No próximo acesso, o admin troca a senha e cadastra o segundo fator de novo.');
}

if (import.meta.main) {
  await executar();
}
