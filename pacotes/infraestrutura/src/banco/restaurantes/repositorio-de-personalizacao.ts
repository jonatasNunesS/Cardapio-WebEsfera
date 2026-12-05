import {
  CODIGOS,
  ErroEstadoInconsistente,
  type CampoDeImagem,
  type PersonalizacaoEditavel,
  type PersonalizacaoGuardada,
  type RepositorioDePersonalizacao,
} from '@cardapio/aplicacao';
import type { Derivados, TextosDoCardapio } from '@cardapio/dominio';
import { sql } from 'drizzle-orm';
import type { AcessoAoBanco, Transacao } from '../banco.ts';

interface LinhaGuardada extends Record<string, unknown> {
  readonly nome: string;
  readonly cor_marca: string;
  readonly cor_sobre_marca: string;
  readonly cor_marca_texto: string;
  readonly logo_midia_id: string | null;
  readonly capa_midia_id: string | null;
  readonly frase: string;
  readonly link_avaliacao_google: string | null;
  readonly link_instagram: string | null;
  readonly textos: TextosDoCardapio;
  readonly versao: number;
  readonly logo: Derivados | null;
  readonly capa: Derivados | null;
}

const CONSULTA_GUARDADA = sql`
  SELECT r.nome, p.cor_marca, p.cor_sobre_marca, p.cor_marca_texto, p.logo_midia_id, p.capa_midia_id,
         p.frase, p.link_avaliacao_google, p.link_instagram, p.textos, p.versao,
         (SELECT m.derivados FROM midias m WHERE m.id = p.logo_midia_id) AS logo,
         (SELECT m.derivados FROM midias m WHERE m.id = p.capa_midia_id) AS capa
    FROM personalizacoes p JOIN restaurantes r ON r.id = p.restaurante_id`;

function paraGuardada(linha: LinhaGuardada): PersonalizacaoGuardada {
  return {
    nome: linha.nome,
    corMarca: linha.cor_marca,
    corSobreMarca: linha.cor_sobre_marca,
    corMarcaTexto: linha.cor_marca_texto,
    logoMidiaId: linha.logo_midia_id,
    capaMidiaId: linha.capa_midia_id,
    frase: linha.frase,
    linkAvaliacaoGoogle: linha.link_avaliacao_google,
    linkInstagram: linha.link_instagram,
    textos: linha.textos,
    versao: linha.versao,
    logo: linha.logo,
    capa: linha.capa,
  };
}

async function lerGuardada(transacao: Transacao): Promise<PersonalizacaoGuardada | null> {
  const { rows } = await transacao.execute<LinhaGuardada>(CONSULTA_GUARDADA);
  const [linha] = rows;
  return linha === undefined ? null : paraGuardada(linha);
}

async function imagemPronta(
  transacao: Transacao,
  midiaId: string | null,
  finalidade: string,
): Promise<boolean> {
  if (midiaId === null) {
    return true;
  }
  const { rows } = await transacao.execute(sql`
    SELECT 1 FROM midias
     WHERE id = ${midiaId} AND finalidade = ${finalidade} AND situacao = 'pronta' AND descartada_em IS NULL
     FOR UPDATE`);
  return rows.length === 1;
}

async function imagemRecusada(
  transacao: Transacao,
  dados: PersonalizacaoEditavel,
): Promise<CampoDeImagem | undefined> {
  if (!(await imagemPronta(transacao, dados.logoMidiaId, 'logo'))) {
    return 'logoMidiaId';
  }
  return (await imagemPronta(transacao, dados.capaMidiaId, 'capa')) ? undefined : 'capaMidiaId';
}

async function descartarSubstituidas(
  transacao: Transacao,
  antes: PersonalizacaoGuardada | null,
  dados: PersonalizacaoEditavel,
): Promise<void> {
  const trocadas = [
    antes?.logoMidiaId !== dados.logoMidiaId ? antes?.logoMidiaId : null,
    antes?.capaMidiaId !== dados.capaMidiaId ? antes?.capaMidiaId : null,
  ].filter((id): id is string => typeof id === 'string');
  if (trocadas.length === 0) {
    return;
  }
  await transacao.execute(sql`
    WITH descartadas AS (
      UPDATE midias SET descartada_em = now(), atualizado_em = now()
       WHERE descartada_em IS NULL AND id IN (${sql.join(
         trocadas.map((id) => sql`${id}::uuid`),
         sql`, `,
       )})
      RETURNING restaurante_id, id
    )
    INSERT INTO caixa_saida (restaurante_id, tipo_evento, carga)
    SELECT restaurante_id, 'MidiaSubstituida', jsonb_build_object('versao', 1, 'midiaId', id) FROM descartadas`);
}

async function gravar(transacao: Transacao, dados: PersonalizacaoEditavel): Promise<void> {
  await transacao.execute(
    sql`UPDATE restaurantes SET nome = ${dados.nome} WHERE id = app.restaurante_atual()`,
  );
  await transacao.execute(sql`
    INSERT INTO personalizacoes (restaurante_id, cor_marca, cor_sobre_marca, cor_marca_texto, logo_midia_id,
                                 capa_midia_id, logo_url, capa_url, frase, link_avaliacao_google,
                                 link_instagram, textos)
    VALUES (app.restaurante_atual(), ${dados.corMarca}, ${dados.corSobreMarca}, ${dados.corMarcaTexto},
            ${dados.logoMidiaId}, ${dados.capaMidiaId}, NULL, NULL, ${dados.frase}, ${dados.linkAvaliacaoGoogle},
            ${dados.linkInstagram}, ${JSON.stringify(dados.textos)}::jsonb)
    ON CONFLICT (restaurante_id) DO UPDATE SET
      cor_marca = excluded.cor_marca, cor_sobre_marca = excluded.cor_sobre_marca,
      cor_marca_texto = excluded.cor_marca_texto, logo_midia_id = excluded.logo_midia_id,
      capa_midia_id = excluded.capa_midia_id, logo_url = NULL, capa_url = NULL, frase = excluded.frase,
      link_avaliacao_google = excluded.link_avaliacao_google, link_instagram = excluded.link_instagram,
      textos = excluded.textos, versao = personalizacoes.versao + 1, atualizado_em = now()`);
}

function semImagens(guardada: PersonalizacaoGuardada | null) {
  return guardada === null ? null : { ...guardada, logo: undefined, capa: undefined };
}

async function auditar(
  transacao: Transacao,
  autorId: string | null,
  antes: PersonalizacaoGuardada | null,
  depois: PersonalizacaoGuardada | null,
): Promise<void> {
  await transacao.execute(sql`
    INSERT INTO auditoria (restaurante_id, autor_tipo, autor_id, acao, entidade, entidade_id, antes, depois)
    VALUES (app.restaurante_atual(), 'usuario', ${autorId}, 'publicar', 'personalizacao', app.restaurante_atual(),
            ${JSON.stringify(semImagens(antes))}::jsonb, ${JSON.stringify(semImagens(depois))}::jsonb)`);
}

export function criarRepositorioDePersonalizacao(banco: AcessoAoBanco): RepositorioDePersonalizacao {
  return {
    buscar: (restauranteId) => banco.comRestaurante(restauranteId, lerGuardada),
    publicar: (restauranteId, autorId, dados) =>
      banco.comRestaurante(restauranteId, async (transacao) => {
        await transacao.execute(sql`SELECT 1 FROM personalizacoes FOR UPDATE`);
        const campo = await imagemRecusada(transacao, dados);
        if (campo !== undefined) {
          return { tipo: 'imagem-invalida', campo } as const;
        }
        const antes = await lerGuardada(transacao);
        await descartarSubstituidas(transacao, antes, dados);
        await gravar(transacao, dados);
        const depois = await lerGuardada(transacao);
        await auditar(transacao, autorId, antes, depois);
        if (depois === null) {
          throw new ErroEstadoInconsistente(
            CODIGOS.PERSONALIZACAO_CONSULTAR_AUSENTE,
            'A personalização gravada não aparece na mesma transação',
            { modulo: 'personalizacao', casoDeUso: 'publicarPersonalizacao', restauranteId },
          );
        }
        return { tipo: 'publicada', guardada: depois } as const;
      }),
  };
}
