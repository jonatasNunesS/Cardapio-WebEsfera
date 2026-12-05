export { montarAplicacao } from './montarAplicacao.tsx';
export type { Envoltorio } from './montarAplicacao.tsx';
export { aplicarTemaRestaurante, CODIGO_TEMA_COR_INVALIDA, ErroTemaInvalido } from './tema/aplicar-tema.ts';
export type { TemaRestaurante } from './tema/aplicar-tema.ts';
export type { ReportarErro } from './tema/reportar-erro.ts';

export { AberturaDaMesa } from './componentes/abertura/AberturaDaMesa.tsx';
export type { PropriedadesAberturaDaMesa } from './componentes/abertura/AberturaDaMesa.tsx';
export { AvisoDeFechado, TEXTO_PADRAO_DE_FECHADO } from './componentes/abertura/AvisoDeFechado.tsx';
export type { PropriedadesAvisoDeFechado } from './componentes/abertura/AvisoDeFechado.tsx';
export { CabecalhoDoCardapio, classeDaAcaoDoCabecalho } from './componentes/abertura/CabecalhoDoCardapio.tsx';
export type { PropriedadesCabecalhoDoCardapio } from './componentes/abertura/CabecalhoDoCardapio.tsx';
export { Aviso } from './componentes/aviso/Aviso.tsx';
export type { PropriedadesAviso, TipoAviso } from './componentes/aviso/Aviso.tsx';
export { Botao } from './componentes/botao/Botao.tsx';
export type { PropriedadesBotao } from './componentes/botao/Botao.tsx';
export { BotaoIcone } from './componentes/botao/BotaoIcone.tsx';
export type { PropriedadesBotaoIcone } from './componentes/botao/BotaoIcone.tsx';
export { LinkBotao } from './componentes/botao/LinkBotao.tsx';
export type { PropriedadesLinkBotao } from './componentes/botao/LinkBotao.tsx';
export type { VarianteBotao } from './componentes/botao/variantes.ts';
export { AreaTexto } from './componentes/campo/AreaTexto.tsx';
export type { PropriedadesAreaTexto } from './componentes/campo/AreaTexto.tsx';
export { Caixa } from './componentes/campo/Caixa.tsx';
export type { PropriedadesCaixa } from './componentes/campo/Caixa.tsx';
export { CampoTexto } from './componentes/campo/CampoTexto.tsx';
export type { PropriedadesCampoTexto } from './componentes/campo/CampoTexto.tsx';
export { GrupoRadio, Radio } from './componentes/campo/GrupoRadio.tsx';
export type { OpcaoRadio, PropriedadesGrupoRadio } from './componentes/campo/GrupoRadio.tsx';
export { Seletor } from './componentes/campo/Seletor.tsx';
export type { OpcaoSeletor, PropriedadesSeletor } from './componentes/campo/Seletor.tsx';
export { CartaoPrato } from './componentes/cartao-prato/CartaoPrato.tsx';
export type { ImagemPrato, PropriedadesCartaoPrato } from './componentes/cartao-prato/CartaoPrato.tsx';
export { ChipCategoria } from './componentes/chip/ChipCategoria.tsx';
export type { Categoria, PropriedadesChipCategoria } from './componentes/chip/ChipCategoria.tsx';
export { FiltroChip } from './componentes/chip/FiltroChip.tsx';
export type { PropriedadesFiltroChip } from './componentes/chip/FiltroChip.tsx';
export { Esqueleto } from './componentes/esqueleto/Esqueleto.tsx';
export type { PropriedadesEsqueleto } from './componentes/esqueleto/Esqueleto.tsx';
export { FolhaInferior } from './componentes/folha-inferior/FolhaInferior.tsx';
export type { PropriedadesFolhaInferior } from './componentes/folha-inferior/FolhaInferior.tsx';
export { Icone } from './componentes/icone/Icone.tsx';
export type { PropriedadesIcone, TamanhoIcone } from './componentes/icone/Icone.tsx';
export type { NomeIcone } from './componentes/icone/icones.ts';
export { ItemFila } from './componentes/item-fila/ItemFila.tsx';
export type { EstadoItemFila, PropriedadesItemFila } from './componentes/item-fila/ItemFila.tsx';
export { SeloSituacao } from './componentes/selo-situacao/SeloSituacao.tsx';
export type { PropriedadesSeloSituacao, Situacao } from './componentes/selo-situacao/SeloSituacao.tsx';
export { SeletorQuantidade } from './componentes/seletor-quantidade/SeletorQuantidade.tsx';
export type { PropriedadesSeletorQuantidade } from './componentes/seletor-quantidade/SeletorQuantidade.tsx';
export { Tabela } from './componentes/tabela/Tabela.tsx';
export type { ColunaTabela, PropriedadesTabela } from './componentes/tabela/Tabela.tsx';
export { PaginaDeAcesso } from './componentes/pagina-de-acesso/PaginaDeAcesso.tsx';
export type { PropriedadesPaginaDeAcesso } from './componentes/pagina-de-acesso/PaginaDeAcesso.tsx';
export { TelaErro } from './componentes/tela-erro/TelaErro.tsx';
export type { PropriedadesTelaErro } from './componentes/tela-erro/TelaErro.tsx';
export { ProvedorDeToast, useToasts } from './componentes/toast/ProvedorDeToast.tsx';
export type {
  MensagemToast,
  PropriedadesProvedorDeToast,
  Toasts,
} from './componentes/toast/ProvedorDeToast.tsx';
export { Toast } from './componentes/toast/Toast.tsx';
export type { PropriedadesToast } from './componentes/toast/Toast.tsx';
export { ProvedorDeVideos, useCoordenadorDeVideos } from './componentes/video-prato/CoordenadorDeVideos.tsx';
export { VideoPrato } from './componentes/video-prato/VideoPrato.tsx';
export type { PropriedadesVideoPrato } from './componentes/video-prato/VideoPrato.tsx';
export { errosDoProblema, SEM_ERROS, useEnvioDeFormulario } from './formulario/useEnvioDeFormulario.ts';
export type {
  EnvioDeFormulario,
  ErrosDoFormulario,
  ProblemaDoFormulario,
  RespostaDoEnvio,
} from './formulario/useEnvioDeFormulario.ts';
export { formatarReais } from './utilitarios/dinheiro.ts';
