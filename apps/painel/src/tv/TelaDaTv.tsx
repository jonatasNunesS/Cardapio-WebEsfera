import { ROTAS_DAS_TELAS_TV as ROTAS, type RespostaFilaDaTv } from '@cardapio/contratos';
import { Esqueleto, ItemFila } from '@cardapio/ui';
import { useEffect, useState } from 'react';
import { useTempoReal, type EstadoDaConexao } from '../fila/tempo-real.ts';
import { CHAVE_DA_FILA_DA_TV, useFilaDaTv } from './api-da-tv.ts';
import { TelaDePareamento } from './TelaDePareamento.tsx';
import estilos from './Tv.module.css';

const COLUNAS = [
  ['enviado', 'Enviados'],
  ['em_preparo', 'Em preparo'],
  ['pronto', 'Prontos'],
] as const;

const TIPOS = { garcom: 'Chamou o garçom', conta: 'Pediu a conta' } as const;

const TEXTO_DA_CONEXAO: Readonly<Record<EstadoDaConexao, string>> = {
  conectando: 'Conectando',
  'ao-vivo': 'Ao vivo',
  reconectando: 'Reconectando',
};

const minutosDesde = (momento: string, agora: number) =>
  `${String(Math.max(0, Math.floor((agora - Date.parse(momento)) / 60_000)))} min`;

const nada = () => undefined;

function useTemaDaTv() {
  useEffect(() => {
    const raiz = document.documentElement;
    const anterior = raiz.dataset.tema;
    raiz.dataset.tema = 'tv';
    return () => {
      raiz.dataset.tema = anterior;
    };
  }, []);
}

function Quadro({ fila, agora }: { readonly fila: RespostaFilaDaTv; readonly agora: number }) {
  const chamados = fila.chamados.filter((chamado) => chamado.situacao !== 'concluido');
  return (
    <div className={estilos.quadro}>
      <section aria-labelledby="tv-chamados" className={estilos.chamados}>
        <h2 id="tv-chamados">Chamados</h2>
        {chamados.length === 0 ? <p>Nenhum chamado aberto.</p> : null}
        {chamados.map((chamado) => (
          <ItemFila
            key={chamado.id}
            naTv
            mesa={chamado.mesaNumero}
            tipo={TIPOS[chamado.tipo]}
            tempo={minutosDesde(chamado.criadoEm, agora)}
            estado={chamado.situacao === 'em_atendimento' ? 'assumido' : 'novo'}
          />
        ))}
      </section>
      {COLUNAS.map(([situacao, titulo]) => (
        <section key={situacao} aria-label={`Pedidos: ${titulo}`} className={estilos.coluna}>
          <h2>{titulo}</h2>
          {fila.pedidos
            .filter((pedido) => pedido.situacao === situacao)
            .map((pedido) => (
              <article key={pedido.id} className={estilos.pedido}>
                <h3>
                  Mesa {pedido.mesaNumero} · Pedido {pedido.numero}
                  <span className={estilos.tempo}>{minutosDesde(pedido.criadoEm, agora)}</span>
                </h3>
                <ul>
                  {pedido.itens.map((item, indice) => (
                    <li key={`${item.nome}-${String(indice)}`}>
                      {item.quantidade}x {item.nome}
                      {item.observacao === '' ? null : <span className={estilos.obs}>{item.observacao}</span>}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
        </section>
      ))}
    </div>
  );
}

const INTERVALO_DO_RELOGIO_MS = 30_000;

function useAgora(): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const relogio = setInterval(() => {
      setAgora(Date.now());
    }, INTERVALO_DO_RELOGIO_MS);
    return () => {
      clearInterval(relogio);
    };
  }, []);
  return agora;
}

export function TelaDaTv() {
  useTemaDaTv();
  const agora = useAgora();
  const consulta = useFilaDaTv();
  const pareada = consulta.data === undefined || consulta.data.ok || consulta.data.status !== 401;
  const conexao = useTempoReal(pareada ? ROTAS.tempoReal : '', CHAVE_DA_FILA_DA_TV, nada);
  if (!pareada) {
    return <TelaDePareamento />;
  }
  const fila = consulta.data?.ok === true ? consulta.data.dados : null;
  return (
    <main className={estilos.tela}>
      <header className={estilos.topo}>
        <h1>Fila</h1>
        <p className={estilos.conexao}>{TEXTO_DA_CONEXAO[conexao]}</p>
      </header>
      {fila === null ? (
        <Esqueleto rotulo="Carregando a fila" />
      ) : (
        <Quadro fila={fila} agora={Math.max(agora, consulta.dataUpdatedAt)} />
      )}
    </main>
  );
}
