import { Aviso, Esqueleto, formatarReais, Tabela } from '@cardapio/ui';
import { Link } from 'react-router';
import { dia, useCobrancas } from './api-da-gestao.ts';
import estilos from './Plataforma.module.css';

export function TelaCobrancas() {
  const consulta = useCobrancas();
  return (
    <main className={estilos.pagina}>
      <Link to="/">Voltar ao início</Link>
      <h1>Cobranças</h1>
      {consulta.data === undefined ? (
        <Esqueleto rotulo="Carregando as cobranças" />
      ) : consulta.data.ok ? (
        <Tabela
          legenda="Cobranças de todos os restaurantes (somente leitura)"
          linhas={consulta.data.dados.cobrancas}
          chaveDaLinha={(item) => `${item.slug}-${item.venceEm}-${item.situacao}`}
          mensagemVazia="Nenhuma cobrança ainda."
          colunas={[
            {
              chave: 'restaurante',
              titulo: 'Restaurante',
              celula: (item) => <Link to={`/restaurantes/${item.slug}`}>{item.restaurante}</Link>,
            },
            { chave: 'vence', titulo: 'Vencimento', celula: (item) => dia(item.venceEm) },
            {
              chave: 'valor',
              titulo: 'Valor',
              numerica: true,
              celula: (item) => formatarReais(item.valorCentavos),
            },
            { chave: 'situacao', titulo: 'Situação', celula: (item) => item.situacao },
            { chave: 'paga', titulo: 'Paga em', celula: (item) => dia(item.pagaEm) },
          ]}
        />
      ) : (
        <Aviso tipo="erro">{consulta.data.problema.detail}</Aviso>
      )}
    </main>
  );
}
