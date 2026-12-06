import { ROTAS_DO_SUPORTE_NO_PAINEL, type RespostaAcessosDeSuporte } from '@cardapio/contratos';
import type { RespostaDaApi } from '@cardapio/contratos/cliente';
import { Aviso, Esqueleto, Tabela } from '@cardapio/ui';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api.ts';
import painel from './Painel.module.css';

const HORARIO = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const horario = (iso: string | null) => (iso === null ? '' : HORARIO.format(new Date(iso)));

export function Suporte() {
  const consulta = useQuery<RespostaDaApi<RespostaAcessosDeSuporte>>({
    queryKey: ['suporte', 'acessos'],
    queryFn: () => api.pedir('GET', ROTAS_DO_SUPORTE_NO_PAINEL.acessos),
  });
  return (
    <main className={painel.conteudo}>
      <h1 className={painel.titulo}>Acessos do suporte</h1>
      <p>
        Toda vez que o suporte da WebEsfera abre o seu restaurante, fica registrado aqui e você recebe um
        e-mail. O acesso é só de leitura e dura até 30 minutos.
      </p>
      {consulta.data === undefined ? (
        <Esqueleto rotulo="Carregando os acessos" />
      ) : consulta.data.ok ? (
        <Tabela
          legenda="Acessos do suporte"
          linhas={consulta.data.dados.acessos}
          chaveDaLinha={(acesso) => acesso.iniciadoEm}
          mensagemVazia="O suporte nunca acessou o seu restaurante."
          colunas={[
            { chave: 'inicio', titulo: 'Início', celula: (acesso) => horario(acesso.iniciadoEm) },
            {
              chave: 'fim',
              titulo: 'Fim',
              celula: (acesso) => horario(acesso.encerradoEm ?? acesso.expiraEm),
            },
            { chave: 'motivo', titulo: 'Motivo', celula: (acesso) => acesso.motivo },
          ]}
        />
      ) : (
        <Aviso tipo="erro">{consulta.data.problema.detail}</Aviso>
      )}
    </main>
  );
}
