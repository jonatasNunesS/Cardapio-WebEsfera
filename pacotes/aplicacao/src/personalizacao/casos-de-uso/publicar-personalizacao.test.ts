import { CODIGOS, type DadosDaPersonalizacao, type Derivados } from '@cardapio/dominio';
import { describe, expect, it } from 'vitest';
import { PersonalizacoesEmMemoria } from '../../testes/dobles.ts';
import { consultarPersonalizacao } from './consultar-personalizacao.ts';
import { publicarPersonalizacao } from './publicar-personalizacao.ts';

const LOGO = '0193a2b4-5c6d-7e8f-9a0b-1c2d3e4f5a6b';
const CAPA = '0193a2b4-5c6d-7e8f-9a0b-1c2d3e4f5a6c';

const DADOS: DadosDaPersonalizacao = {
  nome: 'Brasa e Trigo',
  corMarca: '#b4441f',
  logoMidiaId: null,
  capaMidiaId: null,
  frase: 'Fogo e fermentação natural',
  linkAvaliacaoGoogle: 'https://g.page/r/brasa/review',
  textos: { boasVindas: 'Olá', aoChamarGarcom: 'Já vamos', restauranteFechado: 'Fechado' },
};
const DONO = { restauranteId: 'r1', papel: 'dono', usuarioId: 'u1' } as const;

function derivados(id: string): Derivados {
  return {
    tipo: 'foto',
    imagem: {
      largura: 640,
      altura: 640,
      variantes: [{ caminho: `r/r1/midias/${id}/imagem-640.webp`, bytes: 1, formato: 'webp', largura: 640 }],
    },
  };
}

function montar() {
  const personalizacoes = new PersonalizacoesEmMemoria();
  const enderecos = { urlPublica: (caminho: string) => `https://midia.exemplo/${caminho}` };
  return { personalizacoes, enderecos };
}

describe('PublicarPersonalizacao', () => {
  it('publica nome e cores calculadas no servidor, sobe a versão e registra o autor', async () => {
    const dependencias = montar();
    const resultado = await publicarPersonalizacao(dependencias, DONO, { ...DADOS, nome: '  Brasa  ' });

    expect(resultado.ok && resultado.valor).toMatchObject({
      nome: 'Brasa',
      corMarca: '#B4441F',
      corSobreMarca: '#FFFFFF',
      corMarcaTexto: '#B4441F',
      versao: 1,
      logo: null,
      capa: null,
    });
    await publicarPersonalizacao(dependencias, DONO, DADOS);
    expect((await consultarPersonalizacao(dependencias, DONO)).versao).toBe(2);
    expect(dependencias.personalizacoes.autores).toEqual(['u1', 'u1']);
  });

  it('logo e capa prontas viram endereços do nosso armazenamento', async () => {
    const dependencias = montar();
    dependencias.personalizacoes.imagensProntas.set(LOGO, { finalidade: 'logo', derivados: derivados(LOGO) });
    dependencias.personalizacoes.imagensProntas.set(CAPA, { finalidade: 'capa', derivados: derivados(CAPA) });
    const resultado = await publicarPersonalizacao(dependencias, DONO, {
      ...DADOS,
      logoMidiaId: LOGO,
      capaMidiaId: CAPA,
    });

    expect(resultado.ok && [resultado.valor.logo?.src, resultado.valor.capa?.src]).toEqual([
      `https://midia.exemplo/r/r1/midias/${LOGO}/imagem-640.webp`,
      `https://midia.exemplo/r/r1/midias/${CAPA}/imagem-640.webp`,
    ]);
  });

  it.each([
    ['imagem não pronta', LOGO, 'logoMidiaId', false],
    ['capa enviada como logo', CAPA, 'logoMidiaId', true],
  ])('recusa %s', async (_caso, logoMidiaId, campo, existeComoCapa) => {
    const dependencias = montar();
    if (existeComoCapa) {
      dependencias.personalizacoes.imagensProntas.set(CAPA, {
        finalidade: 'capa',
        derivados: derivados(CAPA),
      });
    }
    const resultado = await publicarPersonalizacao(dependencias, DONO, { ...DADOS, logoMidiaId });

    expect(!resultado.ok && resultado.erro).toMatchObject({
      codigo: CODIGOS.PERSONALIZACAO_PUBLICAR_IMAGEM_INVALIDA,
      detalhes: { campo },
    });
    expect(dependencias.personalizacoes.porRestaurante.size).toBe(0);
  });

  it('recusa nome vazio', async () => {
    const dependencias = montar();
    const resultado = await publicarPersonalizacao(dependencias, DONO, { ...DADOS, nome: ' ' });
    expect(!resultado.ok && resultado.erro.codigo).toBe(CODIGOS.PERSONALIZACAO_PUBLICAR_NOME_INVALIDO);
  });

  it('recusa cor sem contraste mesmo que o front envie, e devolve a sugestão', async () => {
    const dependencias = montar();
    const resultado = await publicarPersonalizacao(dependencias, DONO, { ...DADOS, corMarca: '#E0B000' });

    expect(!resultado.ok && resultado.erro).toMatchObject({
      codigo: CODIGOS.PERSONALIZACAO_PUBLICAR_COR_SEM_CONTRASTE,
      detalhes: { sugestao: '#A88400' },
    });
    expect(dependencias.personalizacoes.porRestaurante.size).toBe(0);
  });

  it('recusa link que não é do Google', async () => {
    const resultado = await publicarPersonalizacao(montar(), DONO, {
      ...DADOS,
      linkAvaliacaoGoogle: 'https://avaliacoes-falsas.com/google',
    });
    expect(!resultado.ok && resultado.erro.codigo).toBe(CODIGOS.PERSONALIZACAO_PUBLICAR_LINK_INVALIDO);
  });

  it('cozinha não publica', async () => {
    const resultado = await publicarPersonalizacao(
      montar(),
      { restauranteId: 'r1', papel: 'cozinha' },
      DADOS,
    );
    expect(!resultado.ok && resultado.erro.codigo).toBe(CODIGOS.PERSONALIZACAO_PUBLICAR_SEM_PERMISSAO);
  });

  it('consultar sem personalização gravada: erro inesperado', async () => {
    await expect(consultarPersonalizacao(montar(), DONO)).rejects.toMatchObject({
      codigo: CODIGOS.PERSONALIZACAO_CONSULTAR_AUSENTE,
    });
  });
});
