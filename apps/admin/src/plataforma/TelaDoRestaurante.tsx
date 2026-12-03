import {
  rotaCom,
  ROTAS_DA_PLATAFORMA as ROTAS,
  type RespostaFinanceiroDoRestaurante,
} from '@cardapio/contratos';
import { Aviso, Botao, CampoTexto, Esqueleto, formatarReais, Tabela } from '@cardapio/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api.ts';
import {
  CHAVE_DA_VISAO_GERAL,
  CHAVE_DOS_RESTAURANTES,
  NOMES_DAS_SITUACOES,
  useRestaurantes,
} from './api-da-plataforma.ts';
import { ConviteEnviado } from './ConviteEnviado.tsx';
import { LinkDoConviteReserva } from './LinkDoConviteReserva.tsx';
import estilos from './Plataforma.module.css';

const dia = (iso: string | null) => (iso === null ? '' : new Date(iso).toLocaleDateString('pt-BR'));

function Financeiro({ slug }: { readonly slug: string }) {
  const consulta = useQuery({
    queryKey: ['plataforma', 'financeiro', slug],
    queryFn: () => api.pedir<RespostaFinanceiroDoRestaurante>('GET', rotaCom(ROTAS.financeiro, { slug })),
  });
  if (consulta.data === undefined) {
    return <Esqueleto rotulo="Carregando a cobrança" />;
  }
  if (!consulta.data.ok) {
    return <Aviso tipo="erro">{consulta.data.problema.detail}</Aviso>;
  }
  const { assinatura, cobrancas, pagosAposCancelamento } = consulta.data.dados;
  return (
    <section aria-labelledby="titulo-cobranca" className={estilos.secao}>
      <h2 id="titulo-cobranca">Cobrança (somente leitura)</h2>
      <p>
        {assinatura === null
          ? 'Sem assinatura.'
          : `Plano ${assinatura.plano}, assinatura ${assinatura.situacao}, pago até ${dia(assinatura.pagoAte) || 'nunca'}.`}
      </p>
      <Tabela
        legenda="Cobranças"
        linhas={cobrancas}
        chaveDaLinha={(cobranca) => `${cobranca.venceEm}-${cobranca.situacao}`}
        mensagemVazia="Nenhuma cobrança ainda."
        colunas={[
          { chave: 'vence', titulo: 'Vencimento', celula: (cobranca) => dia(cobranca.venceEm) },
          {
            chave: 'valor',
            titulo: 'Valor',
            numerica: true,
            celula: (cobranca) => formatarReais(cobranca.valorCentavos),
          },
          { chave: 'situacao', titulo: 'Situação', celula: (cobranca) => cobranca.situacao },
          { chave: 'paga', titulo: 'Paga em', celula: (cobranca) => dia(cobranca.pagaEm) },
        ]}
      />
      <PagosAposCancelamento pagos={pagosAposCancelamento} />
    </section>
  );
}

type PagoNaApi = RespostaFinanceiroDoRestaurante['pagosAposCancelamento'][number];

function PagosAposCancelamento({ pagos }: { readonly pagos: readonly PagoNaApi[] }) {
  if (pagos.length === 0) {
    return null;
  }
  return (
    <>
      <Aviso tipo="erro">
        Pagamento recebido depois que cancelamos a assinatura. Nada foi ativado: decida no Mercado Pago entre
        estornar ou reativar, conforme o runbook de pagamentos.
      </Aviso>
      <Tabela
        legenda="Pagos após cancelamento"
        linhas={pagos}
        chaveDaLinha={(pago) => pago.mpCobrancaId}
        mensagemVazia=""
        colunas={[
          { chave: 'cobranca', titulo: 'Cobrança no Mercado Pago', celula: (pago) => pago.mpCobrancaId },
          { chave: 'vence', titulo: 'Vencimento', celula: (pago) => dia(pago.venceEm) },
          {
            chave: 'valor',
            titulo: 'Valor',
            numerica: true,
            celula: (pago) => formatarReais(pago.valorCentavos),
          },
          { chave: 'detectado', titulo: 'Detectado em', celula: (pago) => dia(pago.detectadoEm) },
        ]}
      />
    </>
  );
}

function Suspensao({ slug, suspenso }: { readonly slug: string; readonly suspenso: boolean }) {
  const consultas = useQueryClient();
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const enviar = (evento: SubmitEvent<HTMLFormElement>) => {
    evento.preventDefault();
    void api
      .pedir('POST', rotaCom(suspenso ? ROTAS.reativacao : ROTAS.suspensao, { slug }), { motivo })
      .then((resposta) => {
        setErro(resposta.ok ? null : resposta.problema.detail);
        if (resposta.ok) {
          setMotivo('');
          void consultas.invalidateQueries({ queryKey: CHAVE_DOS_RESTAURANTES });
          void consultas.invalidateQueries({ queryKey: CHAVE_DA_VISAO_GERAL });
        }
      });
  };
  return (
    <section aria-labelledby="titulo-suspensao" className={estilos.secao}>
      <h2 id="titulo-suspensao">{suspenso ? 'Reativar' : 'Suspender'}</h2>
      <p>
        {suspenso
          ? 'O restaurante está suspenso: o cardápio fica no ar, mas não recebe pedidos.'
          : 'Suspenso, o restaurante continua com o cardápio no ar, mas não recebe pedidos.'}
      </p>
      <form className={estilos.formulario} onSubmit={enviar}>
        <CampoTexto
          rotulo={suspenso ? 'Motivo da reativação' : 'Motivo da suspensão'}
          required
          minLength={3}
          maxLength={500}
          value={motivo}
          onChange={(evento) => {
            setMotivo(evento.target.value);
          }}
        />
        <Botao type="submit" variante={suspenso ? 'principal' : 'perigo'}>
          {suspenso ? 'Reativar restaurante' : 'Suspender restaurante'}
        </Botao>
      </form>
      {erro === null ? null : <Aviso tipo="erro">{erro}</Aviso>}
    </section>
  );
}

function NovoConvite({ slug }: { readonly slug: string }) {
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const gerar = () => {
    void api.pedir('POST', rotaCom(ROTAS.convite, { slug })).then((resposta) => {
      setErro(resposta.ok ? null : resposta.problema.detail);
      setEnviado(resposta.ok);
    });
  };
  return (
    <section aria-labelledby="titulo-convite" className={estilos.secao}>
      <h2 id="titulo-convite">Convite do dono</h2>
      <p>O convite vai para o e-mail do dono. Um convite novo invalida o anterior.</p>
      <Botao variante="secundario" onClick={gerar}>
        Reenviar convite
      </Botao>
      {erro === null ? null : <Aviso tipo="erro">{erro}</Aviso>}
      <ConviteEnviado para={enviado ? 'o e-mail do dono' : null} />
      <LinkDoConviteReserva slug={slug} />
    </section>
  );
}

export function TelaDoRestaurante() {
  const { slug = '' } = useParams();
  const lista = useRestaurantes();
  const restaurante =
    lista.data?.ok === true ? lista.data.dados.restaurantes.find((item) => item.slug === slug) : undefined;
  return (
    <main className={estilos.pagina}>
      <Link to="/restaurantes">Voltar aos restaurantes</Link>
      <h1>{restaurante?.nome ?? slug}</h1>
      {restaurante === undefined ? (
        <Esqueleto rotulo="Carregando o restaurante" />
      ) : (
        <>
          <p>Situação: {NOMES_DAS_SITUACOES[restaurante.situacao] ?? restaurante.situacao}</p>
          <Suspensao slug={slug} suspenso={restaurante.situacao === 'suspenso'} />
          <NovoConvite slug={slug} />
          <Financeiro slug={slug} />
        </>
      )}
    </main>
  );
}
