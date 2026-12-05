import type { PersonalizacaoEditavel } from '@cardapio/aplicacao';
import type { Derivados } from '@cardapio/dominio';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AcessoAoBanco } from '../banco.ts';
import { criarFonteDoCardapioPublico } from '../cardapio/fonte-do-cardapio-publico.ts';
import { criarRepositorioDeMidias } from '../midia/repositorio-de-midias.ts';
import { criarRepositorioDeHorarios } from '../restaurantes/repositorio-de-horarios.ts';
import { criarRepositorioDePersonalizacao } from '../restaurantes/repositorio-de-personalizacao.ts';
import { abrirBanco, consultarComoAdmin, criarRestauranteDeTeste } from './apoio.ts';

const PERSONALIZACAO: PersonalizacaoEditavel = {
  nome: 'Horta e Brasa',
  corMarca: '#2F6B3A',
  corSobreMarca: '#FFFFFF',
  corMarcaTexto: '#2F6B3A',
  logoMidiaId: null,
  capaMidiaId: null,
  frase: 'Horta e brasa',
  linkAvaliacaoGoogle: 'https://g.page/r/x/review',
  linkInstagram: null,
  textos: { boasVindas: 'Olá', aoChamarGarcom: 'Já vamos', restauranteFechado: 'Fechado' },
};

let banco: AcessoAoBanco;

beforeAll(() => {
  banco = abrirBanco('api');
});

afterAll(async () => {
  await banco.encerrar();
});

function fotoDe(restauranteId: string, midiaId: string): Derivados {
  return {
    tipo: 'foto',
    imagem: {
      largura: 640,
      altura: 640,
      variantes: [
        {
          caminho: `r/${restauranteId}/midias/${midiaId}/imagem-640.webp`,
          bytes: 9000,
          formato: 'webp',
          largura: 640,
        },
      ],
    },
  };
}

async function imagemPronta(restauranteId: string, finalidade: 'logo' | 'capa'): Promise<string> {
  const midias = criarRepositorioDeMidias(banco);
  const { midiaId } = await midias.criarDaIdentidade(restauranteId, {
    finalidade,
    tipoConteudo: 'image/png',
    tamanhoBytes: 1000,
  });
  const tentativa = (await midias.solicitarProcessamento(restauranteId, midiaId, 'enviando')) ?? 0;
  await midias.iniciarProcessamento(restauranteId, midiaId, tentativa);
  await midias.concluir(restauranteId, midiaId, tentativa, fotoDe(restauranteId, midiaId));
  return midiaId;
}

async function linhaDoRestaurante(id: string) {
  const [linha] = await consultarComoAdmin<{ nome: string; slug: string; versao: string }>(
    'SELECT nome, slug, versao_cardapio AS versao FROM restaurantes WHERE id = $1',
    [id],
  );
  return { nome: linha?.nome, slug: linha?.slug, versao: Number(linha?.versao) };
}

describe('personalização', () => {
  it('publicar grava a única linha, muda o nome sem mexer no slug e sobe as versões', async () => {
    const repositorio = criarRepositorioDePersonalizacao(banco);
    const { id, slug } = await criarRestauranteDeTeste(banco);
    const versaoAntes = (await linhaDoRestaurante(id)).versao;

    expect(await repositorio.buscar(id)).toBeNull();
    const primeira = await repositorio.publicar(id, null, PERSONALIZACAO);
    const segunda = await repositorio.publicar(id, null, {
      ...PERSONALIZACAO,
      nome: 'Nova Horta',
      frase: 'Nova',
    });

    expect(primeira.tipo === 'publicada' && primeira.guardada.versao).toBe(1);
    expect(segunda.tipo === 'publicada' && segunda.guardada).toEqual({
      ...PERSONALIZACAO,
      nome: 'Nova Horta',
      frase: 'Nova',
      versao: 2,
      logo: null,
      capa: null,
    });
    const restaurante = await linhaDoRestaurante(id);
    expect(restaurante).toMatchObject({ nome: 'Nova Horta', slug });
    expect(restaurante.versao).toBeGreaterThan(versaoAntes);
  });

  it('cada publicação vai para a auditoria com antes e depois', async () => {
    const repositorio = criarRepositorioDePersonalizacao(banco);
    const { id } = await criarRestauranteDeTeste(banco);
    await repositorio.publicar(id, null, PERSONALIZACAO);
    await repositorio.publicar(id, null, { ...PERSONALIZACAO, nome: 'Outro Nome' });

    const linhas = await consultarComoAdmin<{
      acao: string;
      entidade: string;
      antes: { nome: string } | null;
      depois: { nome: string };
    }>('SELECT acao, entidade, antes, depois FROM auditoria WHERE restaurante_id = $1 ORDER BY id', [id]);
    expect(
      linhas.map((linha) => [linha.acao, linha.entidade, linha.antes?.nome ?? null, linha.depois.nome]),
    ).toEqual([
      ['publicar', 'personalizacao', null, 'Horta e Brasa'],
      ['publicar', 'personalizacao', 'Horta e Brasa', 'Outro Nome'],
    ]);
  });

  it('logo e capa prontas entram, e o cardápio público as lê do nosso armazenamento', async () => {
    const repositorio = criarRepositorioDePersonalizacao(banco);
    const { id } = await criarRestauranteDeTeste(banco);
    const logo = await imagemPronta(id, 'logo');
    const capa = await imagemPronta(id, 'capa');
    const resultado = await repositorio.publicar(id, null, {
      ...PERSONALIZACAO,
      logoMidiaId: logo,
      capaMidiaId: capa,
    });

    expect(resultado.tipo === 'publicada' && resultado.guardada.logo).toEqual(fotoDe(id, logo));
    const publico = await criarFonteDoCardapioPublico(banco).ler(id);
    expect(publico.personalizacao).toMatchObject({ logo: fotoDe(id, logo), capa: fotoDe(id, capa) });
    expect(publico.personalizacao).not.toHaveProperty('logoUrl');
  });

  it('recusa imagem não pronta, de outra finalidade ou de outro restaurante, sem gravar nada', async () => {
    const repositorio = criarRepositorioDePersonalizacao(banco);
    const [a, b] = [await criarRestauranteDeTeste(banco), await criarRestauranteDeTeste(banco)];
    const capaDeA = await imagemPronta(a.id, 'capa');
    const logoDeB = await imagemPronta(b.id, 'logo');
    const { midiaId: enviando } = await criarRepositorioDeMidias(banco).criarDaIdentidade(a.id, {
      finalidade: 'logo',
      tipoConteudo: 'image/png',
      tamanhoBytes: 1000,
    });

    for (const logoMidiaId of [capaDeA, logoDeB, enviando]) {
      expect(await repositorio.publicar(a.id, null, { ...PERSONALIZACAO, logoMidiaId })).toEqual({
        tipo: 'imagem-invalida',
        campo: 'logoMidiaId',
      });
    }
    expect(await repositorio.buscar(a.id)).toBeNull();
  });

  it('trocar a logo descarta a anterior e avisa a limpeza como substituída, sem apagar na hora', async () => {
    const repositorio = criarRepositorioDePersonalizacao(banco);
    const { id } = await criarRestauranteDeTeste(banco);
    const antiga = await imagemPronta(id, 'logo');
    await repositorio.publicar(id, null, { ...PERSONALIZACAO, logoMidiaId: antiga });
    const nova = await imagemPronta(id, 'logo');
    await repositorio.publicar(id, null, { ...PERSONALIZACAO, logoMidiaId: nova });

    const descartadas = await consultarComoAdmin<{ id: string }>(
      'SELECT id FROM midias WHERE restaurante_id = $1 AND descartada_em IS NOT NULL',
      [id],
    );
    const eventos = await consultarComoAdmin<{ carga: { midiaId: string } }>(
      `SELECT carga FROM caixa_saida WHERE restaurante_id = $1 AND tipo_evento = 'MidiaSubstituida'`,
      [id],
    );
    const imediatos = await consultarComoAdmin(
      `SELECT 1 FROM caixa_saida WHERE restaurante_id = $1 AND tipo_evento = 'MidiaDescartada'`,
      [id],
    );
    expect(descartadas.map((linha) => linha.id)).toEqual([antiga]);
    expect(eventos.map((linha) => linha.carga.midiaId)).toEqual([antiga]);
    expect(imediatos).toEqual([]);
  });

  it('um envio novo não descarta a logo publicada', async () => {
    const repositorio = criarRepositorioDePersonalizacao(banco);
    const { id } = await criarRestauranteDeTeste(banco);
    const publicada = await imagemPronta(id, 'logo');
    await repositorio.publicar(id, null, { ...PERSONALIZACAO, logoMidiaId: publicada });
    const rascunho = await imagemPronta(id, 'logo');
    await imagemPronta(id, 'logo');

    const descartadas = await consultarComoAdmin<{ id: string }>(
      'SELECT id FROM midias WHERE restaurante_id = $1 AND descartada_em IS NOT NULL',
      [id],
    );
    expect(descartadas.map((linha) => linha.id)).toEqual([rascunho]);
  });

  it('publicar em A não altera B', async () => {
    const repositorio = criarRepositorioDePersonalizacao(banco);
    const [a, b] = [await criarRestauranteDeTeste(banco), await criarRestauranteDeTeste(banco)];
    await repositorio.publicar(b.id, null, PERSONALIZACAO);
    await repositorio.publicar(a.id, null, { ...PERSONALIZACAO, nome: 'Só A', corMarca: '#1F4E8C' });

    expect((await repositorio.buscar(b.id))?.corMarca).toBe('#2F6B3A');
    expect((await linhaDoRestaurante(b.id)).nome).toBe('Horta e Brasa');
  });

  it('o banco recusa cor fora do formato, mesmo que o código deixe passar', async () => {
    const repositorio = criarRepositorioDePersonalizacao(banco);
    const { id } = await criarRestauranteDeTeste(banco);
    await expect(
      repositorio.publicar(id, null, { ...PERSONALIZACAO, corMarca: 'red' }),
    ).rejects.toMatchObject({
      codigo: 'BANCO_CONSULTA_FALHOU',
    });
  });

  it('o banco recusa logo para prato e vídeo como logo', async () => {
    const { id } = await criarRestauranteDeTeste(banco);
    await expect(
      banco.comRestaurante(id, (transacao) =>
        transacao.execute(
          sql`INSERT INTO midias (restaurante_id, finalidade, tipo, tipo_conteudo, tamanho_bytes, caminho_original)
              VALUES (app.restaurante_atual(), 'logo', 'video', 'video/mp4', 10, 'x')`,
        ),
      ),
    ).rejects.toThrow();
  });
});

describe('horários', () => {
  it('substitui a semana inteira do restaurante', async () => {
    const repositorio = criarRepositorioDeHorarios(banco);
    const { id } = await criarRestauranteDeTeste(banco);
    await repositorio.substituir(id, [
      { diaSemana: 1, abre: '11:30', fecha: '15:00' },
      { diaSemana: 5, abre: '18:00', fecha: '02:00' },
    ]);
    await repositorio.substituir(id, [{ diaSemana: 2, abre: '12:00', fecha: '16:00' }]);

    const linhas = await consultarComoAdmin<{ dia_semana: number; abre: string; fecha: string }>(
      'SELECT dia_semana, abre::text, fecha::text FROM horarios WHERE restaurante_id = $1',
      [id],
    );
    expect(linhas).toEqual([{ dia_semana: 2, abre: '12:00:00', fecha: '16:00:00' }]);
  });
});
