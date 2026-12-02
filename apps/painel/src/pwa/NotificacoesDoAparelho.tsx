import { reportarErroWeb } from '@cardapio/observabilidade/web';
import { Aviso, Botao } from '@cardapio/ui';
import { useEffect, useState } from 'react';
import { ativarPush, desativarPush, situacaoDoPush, type SituacaoDoPush } from './ativar-push.ts';

const TEXTOS: Readonly<Record<Exclude<SituacaoDoPush, 'ativo' | 'inativo'>, string>> = {
  'sem-suporte':
    'Este navegador não recebe notificações. No iPhone, instale o painel na tela inicial (Compartilhar, Adicionar à Tela de Início) e abra por lá.',
  indisponivel: 'As notificações ainda não estão ligadas neste restaurante.',
  bloqueado: 'As notificações estão bloqueadas neste aparelho. Libere nas configurações do navegador.',
};

export function NotificacoesDoAparelho() {
  const [situacao, setSituacao] = useState<SituacaoDoPush | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    situacaoDoPush().then(setSituacao, (erro: unknown) => {
      reportarErroWeb(erro, { tarefa: 'situacaoDoPush' });
      setSituacao('sem-suporte');
    });
  }, []);
  if (situacao === null) {
    return null;
  }
  if (situacao !== 'ativo' && situacao !== 'inativo') {
    return <Aviso tipo="informacao">{TEXTOS[situacao]}</Aviso>;
  }
  const alternar = () => {
    setOcupado(true);
    (situacao === 'ativo' ? desativarPush() : ativarPush()).then(
      (nova) => {
        setSituacao(nova);
        setOcupado(false);
      },
      (erro: unknown) => {
        reportarErroWeb(erro, { tarefa: 'alternarPush' });
        setOcupado(false);
      },
    );
  };
  return (
    <Botao variante="secundario" aria-pressed={situacao === 'ativo'} disabled={ocupado} onClick={alternar}>
      {situacao === 'ativo' ? 'Notificações ligadas neste aparelho' : 'Ligar notificações neste aparelho'}
    </Botao>
  );
}
