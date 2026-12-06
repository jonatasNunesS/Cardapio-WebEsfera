import { rotaCom, ROTAS_DA_GESTAO, type RespostaDetalheDoRestaurante } from '@cardapio/contratos';
import { Aviso, Botao, CampoTexto, Tabela } from '@cardapio/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../api.ts';
import { CHAVE_DA_PLATAFORMA, dia } from './api-da-gestao.ts';
import estilos from './Plataforma.module.css';

interface Propriedades {
  readonly slug: string;
  readonly anteriores: RespostaDetalheDoRestaurante['slugsAnteriores'];
}

export function TrocaDeSlug({ slug, anteriores }: Propriedades) {
  const consultas = useQueryClient();
  const navegar = useNavigate();
  const [campos, setCampos] = useState({ slugNovo: '', confirmacao: '', motivo: '' });
  const [erro, setErro] = useState<string | null>(null);
  const mudar = (campo: keyof typeof campos) => (evento: { target: { value: string } }) => {
    setCampos({ ...campos, [campo]: evento.target.value });
  };
  const enviar = (evento: SubmitEvent<HTMLFormElement>) => {
    evento.preventDefault();
    void api
      .pedir<{ slug: string }>('POST', rotaCom(ROTAS_DA_GESTAO.trocaDeSlug, { slug }), campos)
      .then((resposta) => {
        setErro(resposta.ok ? null : resposta.problema.detail);
        if (resposta.ok) {
          void consultas.invalidateQueries({ queryKey: CHAVE_DA_PLATAFORMA });
          void navegar(`/restaurantes/${resposta.dados.slug}`, { replace: true });
        }
      });
  };
  return (
    <section aria-labelledby="titulo-slug" className={estilos.secao}>
      <h2 id="titulo-slug">Endereço do cardápio</h2>
      <p>
        Endereço atual: <strong>{slug}</strong>. Os links e QR Codes já impressos continuam abrindo a mesa
        certa: o endereço antigo redireciona para o novo.
      </p>
      <form className={estilos.formulario} onSubmit={enviar}>
        <CampoTexto
          rotulo="Endereço novo"
          required
          maxLength={60}
          value={campos.slugNovo}
          onChange={mudar('slugNovo')}
        />
        <CampoTexto
          rotulo="Repita o endereço novo"
          required
          maxLength={60}
          autoComplete="off"
          value={campos.confirmacao}
          onChange={mudar('confirmacao')}
        />
        <CampoTexto
          rotulo="Motivo da troca"
          required
          minLength={3}
          maxLength={500}
          value={campos.motivo}
          onChange={mudar('motivo')}
        />
        <Botao type="submit" variante="perigo">
          Trocar endereço
        </Botao>
      </form>
      {erro === null ? null : <Aviso tipo="erro">{erro}</Aviso>}
      <Tabela
        legenda="Endereços anteriores"
        linhas={anteriores}
        chaveDaLinha={(item) => item.slug}
        mensagemVazia="Nenhum endereço anterior."
        colunas={[
          { chave: 'slug', titulo: 'Endereço', celula: (item) => item.slug },
          { chave: 'desde', titulo: 'Criado em', celula: (item) => dia(item.criadoEm) },
        ]}
      />
    </section>
  );
}
