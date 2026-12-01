import {
  rotaCom,
  ROTAS_DAS_TELAS_TV as ROTAS,
  type CodigoDeTvGeradoApi,
  type RespostaTelasTv,
  type TelaTvApi,
} from '@cardapio/contratos';
import type { RespostaDaApi } from '@cardapio/contratos/cliente';
import { Aviso, Botao, CampoTexto, Esqueleto, useToasts } from '@cardapio/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { Link } from 'react-router';
import { api } from '../api.ts';
import painel from '../telas/Painel.module.css';
import estilos from './Fila.module.css';

const CHAVE_DAS_TELAS = ['telas-tv'] as const;

const dataHora = (momento: string) =>
  new Date(momento).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function CodigoGerado({ gerado }: { readonly gerado: CodigoDeTvGeradoApi }) {
  const agrupado = `${gerado.codigo.slice(0, 4)}-${gerado.codigo.slice(4)}`;
  return (
    <Aviso tipo="aviso" titulo="Código da TV">
      <p className={estilos.codigoDaTv}>{agrupado}</p>
      <p>
        Na TV, abra o painel em /tv e digite este código. Ele aparece só agora, vale até{' '}
        {new Date(gerado.expiraEm).toLocaleTimeString('pt-BR', { timeStyle: 'short' })} e funciona uma vez só.
      </p>
    </Aviso>
  );
}

function NovoCodigo() {
  const consultas = useQueryClient();
  const [nome, setNome] = useState('');
  const [gerado, setGerado] = useState<CodigoDeTvGeradoApi | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const gerar = (evento: SubmitEvent<HTMLFormElement>) => {
    evento.preventDefault();
    void api.pedir<CodigoDeTvGeradoApi>('POST', ROTAS.codigo, { nome }).then(async (resposta) => {
      setErro(resposta.ok ? null : resposta.problema.detail);
      setGerado(resposta.ok ? resposta.dados : null);
      await consultas.invalidateQueries({ queryKey: CHAVE_DAS_TELAS });
    });
  };
  return (
    <section aria-labelledby="titulo-nova-tv" className={estilos.secao}>
      <h2 id="titulo-nova-tv">Conectar uma TV</h2>
      <form onSubmit={gerar} className={estilos.formularioDaTv}>
        <CampoTexto
          rotulo="Nome da TV"
          dica="Por exemplo, TV da cozinha."
          value={nome}
          maxLength={40}
          onChange={(evento) => {
            setNome(evento.target.value);
          }}
          erro={erro ?? undefined}
        />
        <Botao type="submit" disabled={nome.trim() === ''}>
          Gerar código
        </Botao>
      </form>
      {gerado === null ? null : <CodigoGerado gerado={gerado} />}
    </section>
  );
}

function TelaConectada({ tela }: { readonly tela: TelaTvApi }) {
  const consultas = useQueryClient();
  const toasts = useToasts();
  const revogar = () => {
    void api.pedir('POST', rotaCom(ROTAS.revogacao, { id: tela.id })).then(async (resposta) => {
      toasts.mostrar(
        resposta.ok
          ? { tipo: 'sucesso', texto: `${tela.nome} foi desconectada.` }
          : { tipo: 'erro', texto: resposta.problema.detail },
      );
      await consultas.invalidateQueries({ queryKey: CHAVE_DAS_TELAS });
    });
  };
  return (
    <li className={estilos.cartao}>
      <strong>{tela.nome}</strong>
      <span>
        Conectada em {dataHora(tela.criadaEm)}. Último uso: {dataHora(tela.ultimoUsoEm)}.
      </span>
      <Botao variante="perigo" onClick={revogar} aria-label={`Revogar ${tela.nome}`}>
        Revogar
      </Botao>
    </li>
  );
}

export function TelasTv() {
  const consulta = useQuery<RespostaDaApi<RespostaTelasTv>>({
    queryKey: CHAVE_DAS_TELAS,
    queryFn: () => api.pedir<RespostaTelasTv>('GET', ROTAS.telas),
  });
  const telas = consulta.data?.ok === true ? consulta.data.dados.telas : null;
  return (
    <main className={painel.conteudo}>
      <p>
        <Link to="/fila">Voltar para a fila</Link>
      </p>
      <h1 className={painel.titulo}>Telas da fila</h1>
      <p>A TV mostra a fila só para leitura: mesa, itens e situação, sem nomes nem valores.</p>
      <NovoCodigo />
      <section aria-labelledby="titulo-telas" className={estilos.secao}>
        <h2 id="titulo-telas">TVs conectadas</h2>
        {telas === null ? <Esqueleto rotulo="Carregando as TVs" /> : null}
        {telas?.length === 0 ? <p>Nenhuma TV conectada.</p> : null}
        <ul className={estilos.listaDeTelas}>
          {telas?.map((tela) => (
            <TelaConectada key={tela.id} tela={tela} />
          ))}
        </ul>
      </section>
    </main>
  );
}
