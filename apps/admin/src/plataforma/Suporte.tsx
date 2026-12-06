import { rotaCom, ROTAS_DA_GESTAO, type RespostaLeituraDeSuporte } from '@cardapio/contratos';
import { Aviso, Botao, CampoTexto, Esqueleto, formatarReais, Tabela } from '@cardapio/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { api } from '../api.ts';
import { CHAVE_DA_PLATAFORMA, horario, useLeituraDeSuporte } from './api-da-gestao.ts';
import estilos from './Plataforma.module.css';

function AbrirSuporte({ slug }: { readonly slug: string }) {
  const consultas = useQueryClient();
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const enviar = (evento: SubmitEvent<HTMLFormElement>) => {
    evento.preventDefault();
    void api.pedir('POST', rotaCom(ROTAS_DA_GESTAO.suporte, { slug }), { motivo }).then((resposta) => {
      setErro(resposta.ok ? null : resposta.problema.detail);
      if (resposta.ok) {
        void consultas.invalidateQueries({ queryKey: CHAVE_DA_PLATAFORMA });
      }
    });
  };
  return (
    <>
      <p>
        O acesso é só de leitura e vale 30 minutos. O motivo e cada consulta ficam na auditoria, e o dono
        recebe um e-mail e vê o registro no painel dele.
      </p>
      <form className={estilos.formulario} onSubmit={enviar}>
        <CampoTexto
          rotulo="Motivo do acesso"
          required
          minLength={3}
          maxLength={500}
          value={motivo}
          onChange={(evento) => {
            setMotivo(evento.target.value);
          }}
        />
        <Botao type="submit">Abrir acesso de suporte</Botao>
      </form>
      {erro === null ? null : <Aviso tipo="erro">{erro}</Aviso>}
    </>
  );
}

function Dono({ slug, dono }: { readonly slug: string; readonly dono: RespostaLeituraDeSuporte['dono'] }) {
  const [revelado, setRevelado] = useState<string | null>(null);
  if (dono === null) {
    return <p>Sem dono vinculado.</p>;
  }
  const revelar = () => {
    void api
      .pedir<{ email: string }>('POST', rotaCom(ROTAS_DA_GESTAO.emailDoDono, { slug }))
      .then((resposta) => {
        setRevelado(resposta.ok ? resposta.dados.email : null);
      });
  };
  return (
    <dl className={estilos.indicadores}>
      <div>
        <dt>Responsável</dt>
        <dd>{dono.nome}</dd>
      </div>
      <div>
        <dt>E-mail</dt>
        <dd>{revelado ?? dono.email}</dd>
        {revelado === null ? (
          <Botao variante="secundario" onClick={revelar}>
            Mostrar e-mail completo (fica registrado)
          </Botao>
        ) : null}
      </div>
    </dl>
  );
}

function Leitura({ slug, leitura }: { readonly slug: string; readonly leitura: RespostaLeituraDeSuporte }) {
  return (
    <>
      <Dono slug={slug} dono={leitura.dono} />
      <p>Chamados abertos agora: {leitura.chamadosAbertos}</p>
      <Tabela
        legenda="Últimos pedidos"
        linhas={leitura.pedidos}
        chaveDaLinha={(pedido) => String(pedido.numero)}
        mensagemVazia="Nenhum pedido ainda."
        colunas={[
          { chave: 'numero', titulo: 'Pedido', numerica: true, celula: (pedido) => pedido.numero },
          { chave: 'mesa', titulo: 'Mesa', numerica: true, celula: (pedido) => pedido.mesa ?? '' },
          { chave: 'situacao', titulo: 'Situação', celula: (pedido) => pedido.situacao },
          {
            chave: 'total',
            titulo: 'Total',
            numerica: true,
            celula: (pedido) => formatarReais(pedido.totalCentavos),
          },
          { chave: 'quando', titulo: 'Criado em', celula: (pedido) => horario(pedido.criadoEm) },
        ]}
      />
      <Tabela
        legenda="Mídias com falha"
        linhas={leitura.midiasComFalha}
        chaveDaLinha={(midia) => `${midia.atualizadaEm}-${midia.prato ?? midia.finalidade}`}
        mensagemVazia="Nenhuma mídia com falha."
        colunas={[
          { chave: 'prato', titulo: 'Prato ou uso', celula: (midia) => midia.prato ?? midia.finalidade },
          { chave: 'tipo', titulo: 'Tipo', celula: (midia) => midia.tipo },
          { chave: 'motivo', titulo: 'Motivo', celula: (midia) => midia.motivo ?? '' },
          { chave: 'quando', titulo: 'Quando', celula: (midia) => horario(midia.atualizadaEm) },
        ]}
      />
    </>
  );
}

export function Suporte({ slug, suporteAte }: { readonly slug: string; readonly suporteAte: string | null }) {
  const consultas = useQueryClient();
  const leitura = useLeituraDeSuporte(slug, suporteAte !== null);
  const encerrar = () => {
    void api.pedir('DELETE', rotaCom(ROTAS_DA_GESTAO.suporte, { slug })).then(() => {
      void consultas.invalidateQueries({ queryKey: CHAVE_DA_PLATAFORMA });
    });
  };
  return (
    <section aria-labelledby="titulo-suporte" className={estilos.secao}>
      <h2 id="titulo-suporte">Acesso de suporte</h2>
      {suporteAte === null ? (
        <AbrirSuporte slug={slug} />
      ) : (
        <>
          <p>Acesso aberto até {horario(suporteAte)}.</p>
          <Botao variante="secundario" onClick={encerrar}>
            Encerrar acesso de suporte
          </Botao>
          {leitura.data === undefined ? (
            <Esqueleto rotulo="Carregando os dados do suporte" />
          ) : leitura.data.ok ? (
            <Leitura slug={slug} leitura={leitura.data.dados} />
          ) : (
            <Aviso tipo="erro">{leitura.data.problema.detail}</Aviso>
          )}
        </>
      )}
    </section>
  );
}
