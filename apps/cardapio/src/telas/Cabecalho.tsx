import { CabecalhoDoCardapio, classeDaAcaoDoCabecalho, Icone } from '@cardapio/ui';
import { Link } from 'react-router';
import { useCaminho, useMesaPronta } from '../dados/contexto.ts';

export function Cabecalho() {
  const { mesa, cardapio } = useMesaPronta();
  const caminho = useCaminho();
  return (
    <CabecalhoDoCardapio
      nomeDoRestaurante={cardapio.restaurante.nome}
      numeroDaMesa={mesa.numero}
      logoUrl={cardapio.personalizacao?.logoUrl ?? null}
    >
      <Link className={classeDaAcaoDoCabecalho} to={caminho('/busca')}>
        <Icone nome="buscar" tamanho={16} />
        Buscar prato ou ingrediente
      </Link>
      <Link className={classeDaAcaoDoCabecalho} to={caminho('/atendimento')}>
        <Icone nome="chamarGarcom" tamanho={16} />
        Chamar garçom ou pedir a conta
      </Link>
    </CabecalhoDoCardapio>
  );
}
