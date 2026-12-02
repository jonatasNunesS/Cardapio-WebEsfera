import { ROTAS_DAS_TELAS_TV as ROTAS } from '@cardapio/contratos';
import { Aviso, Botao, CampoTexto } from '@cardapio/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { api } from '../api.ts';
import { CHAVE_DA_FILA_DA_TV } from './api-da-tv.ts';
import estilos from './Tv.module.css';

export function TelaDePareamento() {
  const consultas = useQueryClient();
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const parear = (evento: SubmitEvent<HTMLFormElement>) => {
    evento.preventDefault();
    setEnviando(true);
    void api.pedir('POST', ROTAS.pareamento, { codigo }).then(async (resposta) => {
      setEnviando(false);
      setErro(resposta.ok ? null : resposta.problema.detail);
      if (resposta.ok) {
        await consultas.invalidateQueries({ queryKey: CHAVE_DA_FILA_DA_TV });
      }
    });
  };
  return (
    <main className={estilos.pareamento}>
      <h1>Conectar esta TV à fila</h1>
      <p>No painel, abra Fila, depois Telas da fila, e gere um código. Ele vale por 10 minutos.</p>
      <form onSubmit={parear} className={estilos.formulario}>
        <CampoTexto
          rotulo="Código da TV"
          value={codigo}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          onChange={(evento) => {
            setCodigo(evento.target.value);
          }}
          erro={erro ?? undefined}
        />
        <Botao type="submit" disabled={enviando || codigo.trim() === ''}>
          Conectar
        </Botao>
      </form>
      <Aviso tipo="informacao">A TV só mostra a fila: mesa, itens e situação. Ela não muda nada.</Aviso>
    </main>
  );
}
