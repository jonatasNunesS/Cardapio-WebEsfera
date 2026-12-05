import {
  ROTAS_DO_PAINEL,
  type CorpoPublicarPersonalizacao,
  type RespostaPersonalizacao,
} from '@cardapio/contratos';
import { reportarErroWeb } from '@cardapio/observabilidade/web';
import type { AjusteDaCor } from '@cardapio/regras-de-cor';
import {
  aplicarTemaRestaurante,
  AreaTexto,
  Aviso,
  Botao,
  CampoTexto,
  Esqueleto,
  useEnvioDeFormulario,
  useToasts,
} from '@cardapio/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, CHAVE_DA_SESSAO, useSessao } from '../api.ts';
import estilos from './Painel.module.css';
import { CampoDeImagem } from './personalizacao/CampoDeImagem.tsx';
import { contrasteParaExibir, corDaPrevia } from './personalizacao/cor-da-previa.ts';
import { PreviaDoCardapio } from './personalizacao/PreviaDoCardapio.tsx';
import local from './personalizacao/Personalizacao.module.css';

const CHAVE = ['personalizacao'] as const;

type Textos = CorpoPublicarPersonalizacao['textos'];

function paraFormulario(guardada: RespostaPersonalizacao): CorpoPublicarPersonalizacao {
  return {
    nome: guardada.nome,
    corMarca: guardada.corMarca,
    logoMidiaId: guardada.logoMidiaId,
    capaMidiaId: guardada.capaMidiaId,
    frase: guardada.frase,
    linkAvaliacaoGoogle: guardada.linkAvaliacaoGoogle,
    linkInstagram: guardada.linkInstagram,
    textos: guardada.textos,
  };
}

function SugestaoDeCor({ ajuste, aoUsar }: { ajuste: AjusteDaCor | null; aoUsar: (cor: string) => void }) {
  const sugestao = ajuste?.sugestao ?? null;
  if (ajuste === null || sugestao === null) {
    return null;
  }
  const { avaliacao } = ajuste;
  return (
    <Aviso
      tipo="aviso"
      titulo={`Sugestão: ${sugestao}`}
      acao={
        <Botao
          variante="secundario"
          onClick={() => {
            aoUsar(sugestao);
          }}
        >
          Usar este tom
        </Botao>
      }
    >
      Texto do botão {contrasteParaExibir(avaliacao.contrasteTexto)}:1 (mínimo 4,5) e destaque contra o fundo{' '}
      {contrasteParaExibir(avaliacao.contrasteFundo)}:1 (mínimo 3). O tom sugerido é o mais próximo que fica
      legível, e é ele que aparece na prévia.
    </Aviso>
  );
}

function AmostraDaCorPublicada({ publicada }: { publicada: RespostaPersonalizacao }) {
  const amostraRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (amostraRef.current !== null) {
      aplicarTemaRestaurante(amostraRef.current, publicada, reportarErroWeb);
    }
  }, [publicada]);
  return <span ref={amostraRef} aria-hidden="true" className={estilos.amostra} />;
}

interface Imagens {
  readonly logo: string | null;
  readonly capa: string | null;
}

function imagensDe(guardada: RespostaPersonalizacao): Imagens {
  return { logo: guardada.logo?.src ?? null, capa: guardada.capa?.src ?? null };
}

function mesmoConteudo(a: CorpoPublicarPersonalizacao, b: CorpoPublicarPersonalizacao): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function useFormulario(inicial: RespostaPersonalizacao) {
  const [dados, setDados] = useState(() => paraFormulario(inicial));
  const [imagens, setImagens] = useState(() => imagensDe(inicial));
  const consultas = useQueryClient();
  const toasts = useToasts();
  const envio = useEnvioDeFormulario(
    () => api.pedir<RespostaPersonalizacao>('PUT', ROTAS_DO_PAINEL.personalizacao, dados),
    (publicada) => {
      consultas.setQueryData(CHAVE, { ok: true, status: 200, dados: publicada });
      void consultas.invalidateQueries({ queryKey: CHAVE_DA_SESSAO });
      setDados(paraFormulario(publicada));
      setImagens(imagensDe(publicada));
      toasts.mostrar({ tipo: 'sucesso', texto: 'Publicado no cardápio.' });
    },
  );
  const descartar = () => {
    setDados(paraFormulario(inicial));
    setImagens(imagensDe(inicial));
    envio.limpar();
  };
  const definirImagem = useCallback((campo: 'logo' | 'capa', midiaId: string | null, src: string | null) => {
    setDados((atuais) => ({ ...atuais, [`${campo}MidiaId`]: midiaId }));
    setImagens((atuais) => ({ ...atuais, [campo]: src }));
  }, []);
  const alterado = !mesmoConteudo(dados, paraFormulario(inicial));
  return { dados, setDados, imagens, envio, descartar, definirImagem, alterado };
}

type EstadoDoFormulario = ReturnType<typeof useFormulario>;

function SituacaoDaPublicacao({ alterado }: { readonly alterado: boolean }) {
  return (
    <p className={local.situacao} role="status">
      {alterado ? 'Alterações não publicadas' : 'Tudo publicado'}
    </p>
  );
}

function GrupoIdentidade({
  estado,
  slug,
}: {
  readonly estado: EstadoDoFormulario;
  readonly slug: string | null;
}) {
  const { dados, setDados, imagens, envio, definirImagem } = estado;
  const aoProntarLogo = useCallback(
    (id: string, src: string) => {
      definirImagem('logo', id, src);
    },
    [definirImagem],
  );
  const aoProntarCapa = useCallback(
    (id: string, src: string) => {
      definirImagem('capa', id, src);
    },
    [definirImagem],
  );
  return (
    <fieldset className={estilos.grupo}>
      <legend className={estilos.legenda}>Identidade</legend>
      <CampoTexto
        id={envio.idDoCampo('nome')}
        rotulo="Nome do restaurante"
        dica={
          slug === null
            ? 'Mudar o nome não muda o endereço do cardápio nem os QR Codes.'
            : `O endereço continua terminando em /${slug}, e os QR Codes não mudam.`
        }
        value={dados.nome}
        onChange={(evento) => {
          setDados((atuais) => ({ ...atuais, nome: evento.target.value }));
        }}
        erro={envio.erroDe('nome')}
      />
      <CampoDeImagem
        finalidade="logo"
        rotulo="Logo"
        dica="Foto JPEG, PNG ou WebP, de preferência quadrada."
        src={imagens.logo}
        erro={envio.erroDe('logoMidiaId')}
        aoProntar={aoProntarLogo}
        aoRemover={() => {
          definirImagem('logo', null, null);
        }}
      />
      <CampoDeImagem
        finalidade="capa"
        rotulo="Capa"
        dica="Foto JPEG, PNG ou WebP, deitada. Aparece no topo da abertura."
        src={imagens.capa}
        erro={envio.erroDe('capaMidiaId')}
        aoProntar={aoProntarCapa}
        aoRemover={() => {
          definirImagem('capa', null, null);
        }}
      />
      <CampoTexto
        id={envio.idDoCampo('frase')}
        rotulo="Frase de apresentação"
        dica="Até 80 caracteres."
        value={dados.frase}
        onChange={(evento) => {
          setDados((atuais) => ({ ...atuais, frase: evento.target.value }));
        }}
        erro={envio.erroDe('frase')}
      />
    </fieldset>
  );
}

function GrupoCor({
  estado,
  inicial,
}: {
  readonly estado: EstadoDoFormulario;
  readonly inicial: RespostaPersonalizacao;
}) {
  const { dados, setDados, envio } = estado;
  return (
    <fieldset className={estilos.grupo}>
      <legend className={estilos.legenda}>Cor da marca</legend>
      <div className={estilos.cor}>
        <AmostraDaCorPublicada publicada={inicial} />
        <CampoTexto
          id={envio.idDoCampo('corMarca')}
          rotulo="Cor em hexadecimal"
          dica={`Publicada: ${inicial.corMarca}. Só publica se ficar legível no cardápio.`}
          value={dados.corMarca}
          onChange={(evento) => {
            setDados((atuais) => ({ ...atuais, corMarca: evento.target.value }));
          }}
          erro={envio.erroDe('corMarca')}
        />
      </div>
      <SugestaoDeCor
        ajuste={corDaPrevia(dados.corMarca, inicial).ajuste}
        aoUsar={(cor) => {
          setDados((atuais) => ({ ...atuais, corMarca: cor }));
          envio.limpar();
        }}
      />
    </fieldset>
  );
}

function GrupoTextos({ estado }: { readonly estado: EstadoDoFormulario }) {
  const { dados, setDados, envio } = estado;
  const mudarTexto = (campo: keyof Textos) => (evento: { target: { value: string } }) => {
    setDados((atuais) => ({ ...atuais, textos: { ...atuais.textos, [campo]: evento.target.value } }));
  };
  return (
    <fieldset className={estilos.grupo}>
      <legend className={estilos.legenda}>Textos do cardápio</legend>
      <AreaTexto
        id={envio.idDoCampo('boasVindas')}
        rotulo="Boas-vindas"
        value={dados.textos.boasVindas}
        onChange={mudarTexto('boasVindas')}
        erro={envio.erroDe('boasVindas')}
      />
      <AreaTexto
        id={envio.idDoCampo('aoChamarGarcom')}
        rotulo="Ao chamar o garçom"
        value={dados.textos.aoChamarGarcom}
        onChange={mudarTexto('aoChamarGarcom')}
        erro={envio.erroDe('aoChamarGarcom')}
      />
      <AreaTexto
        id={envio.idDoCampo('restauranteFechado')}
        rotulo="Restaurante fechado"
        dica="Veja como fica na prévia, em Fechado."
        value={dados.textos.restauranteFechado}
        onChange={mudarTexto('restauranteFechado')}
        erro={envio.erroDe('restauranteFechado')}
      />
    </fieldset>
  );
}

function GrupoLinks({ estado }: { readonly estado: EstadoDoFormulario }) {
  const { dados, setDados, envio } = estado;
  const mudarOpcional =
    (campo: 'linkAvaliacaoGoogle' | 'linkInstagram') => (evento: { target: { value: string } }) => {
      setDados((atuais) => ({ ...atuais, [campo]: evento.target.value === '' ? null : evento.target.value }));
    };
  return (
    <fieldset className={estilos.grupo}>
      <legend className={estilos.legenda}>Avaliação e redes</legend>
      <CampoTexto
        id={envio.idDoCampo('linkAvaliacaoGoogle')}
        rotulo="Link para avaliar no Google"
        type="url"
        dica='Copie o link em "Pedir avaliações" no seu perfil do Google. O botão aparece para todos os clientes.'
        value={dados.linkAvaliacaoGoogle ?? ''}
        onChange={mudarOpcional('linkAvaliacaoGoogle')}
        erro={envio.erroDe('linkAvaliacaoGoogle')}
      />
      <CampoTexto
        id={envio.idDoCampo('linkInstagram')}
        rotulo="Instagram do restaurante (opcional)"
        type="url"
        dica="Endereço do perfil, como https://instagram.com/seurestaurante. Aparece no agradecimento ao fim da visita."
        value={dados.linkInstagram ?? ''}
        onChange={mudarOpcional('linkInstagram')}
        erro={envio.erroDe('linkInstagram')}
      />
    </fieldset>
  );
}

function Formulario({
  inicial,
  slug,
}: {
  readonly inicial: RespostaPersonalizacao;
  readonly slug: string | null;
}) {
  const estado = useFormulario(inicial);
  const { envio, alterado } = estado;
  return (
    <div className={local.disposicao}>
      <form noValidate onSubmit={envio.aoEnviar} className={local.formulario}>
        <SituacaoDaPublicacao alterado={alterado} />
        {envio.erros.geral !== undefined && <Aviso tipo="erro">{envio.erros.geral}</Aviso>}
        <GrupoIdentidade estado={estado} slug={slug} />
        <GrupoCor estado={estado} inicial={inicial} />
        <GrupoTextos estado={estado} />
        <GrupoLinks estado={estado} />
        <div className={local.acoes}>
          <Botao variante="secundario" disabled={!alterado || envio.enviando} onClick={estado.descartar}>
            Descartar
          </Botao>
          <Botao type="submit" carregando={envio.enviando} disabled={!alterado}>
            Publicar no cardápio
          </Botao>
        </div>
      </form>
      <PreviaDoCardapio
        dados={estado.dados}
        publicada={inicial}
        logoUrl={estado.imagens.logo}
        capaUrl={estado.imagens.capa}
      />
    </div>
  );
}

export function Personalizacao() {
  const sessao = useSessao();
  const slug = sessao.data?.ok === true ? (sessao.data.dados.restaurante?.slug ?? null) : null;
  const guardada = useQuery({
    queryKey: CHAVE,
    queryFn: () => api.pedir<RespostaPersonalizacao>('GET', ROTAS_DO_PAINEL.personalizacao),
  });
  return (
    <main className={estilos.conteudo}>
      <h1 className={estilos.titulo}>Personalização</h1>
      {guardada.data?.ok === true ? (
        <Formulario inicial={guardada.data.dados} slug={slug} />
      ) : (
        <Esqueleto rotulo="Carregando a personalização" />
      )}
    </main>
  );
}
