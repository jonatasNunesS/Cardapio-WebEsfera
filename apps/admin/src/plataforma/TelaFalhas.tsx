import { rotaCom, ROTAS_DA_GESTAO, type RespostaJobsComFalha } from '@cardapio/contratos';
import { Aviso, Botao, CampoTexto, Esqueleto, Tabela } from '@cardapio/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { Link } from 'react-router';
import { api } from '../api.ts';
import { CHAVE_DAS_FALHAS, horario, useFalhas } from './api-da-gestao.ts';
import estilos from './Plataforma.module.css';

type Job = RespostaJobsComFalha['jobs'][number];

function Reprocessar({ job }: { readonly job: Job }) {
  const consultas = useQueryClient();
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const enviar = (evento: SubmitEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const rota = rotaCom(ROTAS_DA_GESTAO.reprocessamento, { fila: job.fila, jobId: job.id });
    void api.pedir('POST', rota, { motivo }).then((resposta) => {
      setErro(resposta.ok ? null : resposta.problema.detail);
      if (resposta.ok) {
        void consultas.invalidateQueries({ queryKey: CHAVE_DAS_FALHAS });
      }
    });
  };
  return (
    <form className={estilos.formulario} onSubmit={enviar}>
      <CampoTexto
        rotulo={`Motivo para reprocessar ${job.id}`}
        required
        minLength={3}
        maxLength={500}
        value={motivo}
        onChange={(evento) => {
          setMotivo(evento.target.value);
        }}
      />
      <Botao type="submit" variante="secundario">
        Reprocessar
      </Botao>
      {erro === null ? null : <Aviso tipo="erro">{erro}</Aviso>}
    </form>
  );
}

export function TelaFalhas() {
  const consulta = useFalhas();
  return (
    <main className={estilos.pagina}>
      <Link to="/">Voltar ao início</Link>
      <h1>Jobs com falha</h1>
      <p>Reprocessar fica registrado na auditoria, com o motivo. O painel de filas é só para leitura.</p>
      {consulta.data === undefined ? (
        <Esqueleto rotulo="Carregando as falhas" />
      ) : consulta.data.ok ? (
        <Tabela
          legenda="Falhas recentes"
          linhas={consulta.data.dados.jobs}
          chaveDaLinha={(job) => `${job.fila}-${job.id}`}
          mensagemVazia="Nenhum job com falha."
          colunas={[
            { chave: 'fila', titulo: 'Fila', celula: (job) => job.fila },
            { chave: 'nome', titulo: 'Job', celula: (job) => job.nome },
            { chave: 'tentativas', titulo: 'Tentativas', numerica: true, celula: (job) => job.tentativas },
            { chave: 'quando', titulo: 'Falhou em', celula: (job) => horario(job.falhouEm) },
            { chave: 'motivo', titulo: 'Motivo', celula: (job) => job.motivo },
            { chave: 'acao', titulo: 'Ação', celula: (job) => <Reprocessar job={job} /> },
          ]}
        />
      ) : (
        <Aviso tipo="erro">{consulta.data.problema.detail}</Aviso>
      )}
    </main>
  );
}
