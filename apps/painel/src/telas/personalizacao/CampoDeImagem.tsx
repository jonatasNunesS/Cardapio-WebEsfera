import { MENSAGENS_DA_FALHA, type FinalidadeDaIdentidadeNaApi } from '@cardapio/contratos';
import { Aviso, Botao } from '@cardapio/ui';
import { useEffect, useId, useState, type ChangeEvent } from 'react';
import {
  enviarImagemDaIdentidade,
  TIPOS_DE_IMAGEM_ACEITOS,
  useImagemDaIdentidade,
} from '../../identidade.ts';
import estilos from './Personalizacao.module.css';

export interface PropriedadesCampoDeImagem {
  readonly finalidade: FinalidadeDaIdentidadeNaApi;
  readonly rotulo: string;
  readonly dica: string;
  readonly src: string | null;
  readonly erro?: string | undefined;
  readonly aoProntar: (midiaId: string, src: string) => void;
  readonly aoRemover: () => void;
}

function useEnvio(propriedades: PropriedadesCampoDeImagem) {
  const [pendente, setPendente] = useState<string | null>(null);
  const [falhaDoEnvio, setFalhaDoEnvio] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const consulta = useImagemDaIdentidade(propriedades.finalidade, pendente);
  const midia = pendente !== null && consulta.data?.ok === true ? consulta.data.dados : null;
  const { aoProntar } = propriedades;
  useEffect(() => {
    if (midia?.situacao === 'pronta' && midia.publicada !== null) {
      aoProntar(midia.id, midia.publicada.imagem.src);
    }
  }, [midia, aoProntar]);
  const escolher = async (arquivo: File) => {
    setEnviando(true);
    setFalhaDoEnvio(null);
    setPendente(null);
    const desfecho = await enviarImagemDaIdentidade(propriedades.finalidade, arquivo);
    setEnviando(false);
    if (desfecho.ok) {
      setPendente(desfecho.midiaId);
    } else {
      setFalhaDoEnvio(desfecho.mensagem);
    }
  };
  const terminada = midia?.situacao === 'pronta' || midia?.situacao === 'falhou';
  const falhaNoProcessamento =
    midia?.situacao === 'falhou' ? MENSAGENS_DA_FALHA[midia.motivoFalha ?? 'erro_no_processamento'] : null;
  return {
    ocupado: enviando || (pendente !== null && !terminada),
    falha: falhaDoEnvio ?? falhaNoProcessamento,
    escolher,
  };
}

export function CampoDeImagem(propriedades: PropriedadesCampoDeImagem) {
  const id = useId();
  const { ocupado, falha, escolher } = useEnvio(propriedades);
  const aoEscolher = (evento: ChangeEvent<HTMLInputElement>) => {
    const arquivo = evento.target.files?.[0];
    evento.target.value = '';
    if (arquivo !== undefined) {
      void escolher(arquivo);
    }
  };
  const erro = falha ?? propriedades.erro;
  return (
    <div className={estilos.imagem}>
      {propriedades.src !== null && (
        <img className={estilos.miniatura} src={propriedades.src} alt={`${propriedades.rotulo} atual`} />
      )}
      <label className={estilos.arquivo} htmlFor={id}>
        {propriedades.src === null
          ? `Enviar ${propriedades.rotulo.toLowerCase()}`
          : `Trocar ${propriedades.rotulo.toLowerCase()}`}
        <input
          id={id}
          type="file"
          accept={TIPOS_DE_IMAGEM_ACEITOS}
          disabled={ocupado}
          aria-describedby={`${id}-dica`}
          onChange={aoEscolher}
        />
      </label>
      <p id={`${id}-dica`} className={estilos.dica}>
        {ocupado ? 'Preparando a imagem...' : propriedades.dica}
      </p>
      {propriedades.src !== null && !ocupado && (
        <Botao variante="secundario" onClick={propriedades.aoRemover}>
          Remover {propriedades.rotulo.toLowerCase()}
        </Botao>
      )}
      {erro !== undefined && <Aviso tipo="erro">{erro}</Aviso>}
    </div>
  );
}
