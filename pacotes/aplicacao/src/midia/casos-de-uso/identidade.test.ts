import { CODIGOS } from '@cardapio/dominio';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AcessoAoRestaurante } from '../../compartilhado/acesso.ts';
import { ArmazenamentoEmMemoria, MidiasEmMemoria } from '../../testes/midia-em-memoria.ts';
import { consultarImagemDaIdentidade } from './consultar-imagem-da-identidade.ts';
import { solicitarEnvioDaIdentidade } from './solicitar-envio-da-identidade.ts';

const A = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4aaa';
const B = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4bbb';
const DONO: AcessoAoRestaurante = { restauranteId: A, papel: 'dono' };
const GARCOM: AcessoAoRestaurante = { restauranteId: A, papel: 'garcom' };
const FOTO = { tipoConteudo: 'image/png', tamanhoBytes: 200_000 };

let midias: MidiasEmMemoria;
let armazenamento: ArmazenamentoEmMemoria;

function dependencias() {
  return { midias, armazenamento };
}

async function enviar(finalidade: 'logo' | 'capa') {
  const envio = await solicitarEnvioDaIdentidade(dependencias(), DONO, finalidade, FOTO);
  if (!envio.ok) {
    throw new Error(envio.erro.codigo);
  }
  return envio.valor.midiaId;
}

beforeEach(() => {
  midias = new MidiasEmMemoria();
  armazenamento = new ArmazenamentoEmMemoria();
});

describe('envio de logo e capa', () => {
  it('cria a mídia sem prato, com a finalidade, e devolve a URL assinada no caminho do restaurante', async () => {
    const resultado = await solicitarEnvioDaIdentidade(dependencias(), DONO, 'logo', FOTO);
    const midiaId = resultado.ok ? resultado.valor.midiaId : '';

    expect(resultado.ok && resultado.valor.url).toContain(`r/${A}/midias/${midiaId}/original`);
    expect(await midias.obter(A, midiaId)).toMatchObject({
      finalidade: 'logo',
      pratoId: null,
      tipo: 'foto',
      situacao: 'enviando',
    });
  });

  it('recusa vídeo, tipo desconhecido e quem não gere', async () => {
    const video = await solicitarEnvioDaIdentidade(dependencias(), DONO, 'capa', {
      tipoConteudo: 'video/mp4',
      tamanhoBytes: 1000,
    });
    const svg = await solicitarEnvioDaIdentidade(dependencias(), DONO, 'logo', {
      tipoConteudo: 'image/svg+xml',
      tamanhoBytes: 1000,
    });
    const garcom = await solicitarEnvioDaIdentidade(dependencias(), GARCOM, 'logo', FOTO);

    expect(!video.ok && video.erro.codigo).toBe(CODIGOS.MIDIA_ENVIAR_TIPO_RECUSADO);
    expect(!svg.ok && svg.erro.codigo).toBe(CODIGOS.MIDIA_ENVIAR_TIPO_RECUSADO);
    expect(!garcom.ok && garcom.erro.codigo).toBe(CODIGOS.MIDIA_EDITAR_SEM_PERMISSAO);
    expect(midias.midias.size).toBe(0);
  });

  it('um envio novo descarta o anterior da mesma finalidade que não está publicado', async () => {
    const publicada = await enviar('logo');
    midias.identidadeEmUso.add(publicada);
    const rascunho = await enviar('logo');
    const capa = await enviar('capa');
    await enviar('logo');

    expect((await midias.obter(A, publicada))?.descartada).toBe(false);
    expect((await midias.obter(A, rascunho))?.descartada).toBe(true);
    expect((await midias.obter(A, capa))?.descartada).toBe(false);
  });
});

describe('consulta da imagem', () => {
  it('mostra a situação da imagem do restaurante', async () => {
    const midiaId = await enviar('capa');
    const resultado = await consultarImagemDaIdentidade(dependencias(), DONO, midiaId);
    expect(resultado.ok && resultado.valor).toMatchObject({
      id: midiaId,
      situacao: 'enviando',
      publicada: null,
    });
  });

  it('não mostra imagem de outro restaurante, nem a quem não gere', async () => {
    const midiaId = await enviar('capa');
    const deB = await consultarImagemDaIdentidade(
      dependencias(),
      { restauranteId: B, papel: 'dono' },
      midiaId,
    );
    const garcom = await consultarImagemDaIdentidade(dependencias(), GARCOM, midiaId);

    expect(!deB.ok && deB.erro.codigo).toBe(CODIGOS.MIDIA_EDITAR_NAO_ENCONTRADA);
    expect(!garcom.ok && garcom.erro.codigo).toBe(CODIGOS.MIDIA_EDITAR_SEM_PERMISSAO);
  });
});
