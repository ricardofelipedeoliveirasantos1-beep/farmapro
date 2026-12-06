import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext.js';
import { DemoCatalogService } from '../services/demoCatalogService.js';
import {
  PreVendasApiService,
  PreVendaApiError,
} from '../services/preVendasApiService.js';
import { MedicamentoDemonstrativo } from '../services/demoCatalogData.js';
import {
  CartItemBalcao,
  CartTotals,
  CustomerInfo,
  PreVendaDemo,
  SearchMode,
  VendedorResponsavel,
} from '../types/balcao.js';

import { PainelVendaHeader } from '../components/balcao/PainelVendaHeader.js';
import { OpcaoMenuPainelVenda } from '../components/balcao/PainelVendaMenu.js';
import { CadastrarClienteView } from '../components/balcao/CadastrarClienteView.js';
import { HistoricoComprasView } from '../components/balcao/HistoricoComprasView.js';
import { RelatorioVendasDiaView } from '../components/balcao/RelatorioVendasDiaView.js';
import { TrocaDevolucaoView } from '../components/balcao/TrocaDevolucaoView.js';
import { PesquisaReceitaView } from '../components/balcao/PesquisaReceitaView.js';

import { ProductSearch } from '../components/balcao/ProductSearch.js';
import { ProductResultsTable } from '../components/balcao/ProductResultsTable.js';
import { PinnedProductDetails } from '../components/balcao/PinnedProductDetails.js';
import { InterchangeableSuggestions } from '../components/balcao/InterchangeableSuggestions.js';
import { BalcaoEmptySearchState } from '../components/balcao/BalcaoEmptySearchState.js';
import { AttendanceCart } from '../components/balcao/AttendanceCart.js';
import { CustomerModal } from '../components/balcao/CustomerModal.js';
import { DiscountModal } from '../components/balcao/DiscountModal.js';
import { PreSalesModal } from '../components/balcao/PreSalesModal.js';
import { BalcaoOptionsModal } from '../components/balcao/BalcaoOptionsModal.js';
import { ComprovantePreVendaModal } from '../components/balcao/ComprovantePreVendaModal.js';
import { IdentificarVendedorModal } from '../components/balcao/IdentificarVendedorModal.js';
import { ConfirmarExclusaoModal } from '../components/balcao/ConfirmarExclusaoModal.js';
import { BalcaoFooterShortcuts } from '../components/balcao/BalcaoFooterShortcuts.js';

interface BalcaoConsultaScreenProps {
  aoVoltarPortal?: () => void;
  aoAbrirMenu?: () => void;
  aoTrocarUsuario?: () => void;
  aoBloquearEstacao?: () => void;
  aoSair?: () => void;
}

export const BalcaoConsultaScreen: React.FC<BalcaoConsultaScreenProps> = ({
  aoVoltarPortal: _aoVoltarPortal,
  aoTrocarUsuario,
  aoBloquearEstacao,
  aoSair,
}) => {
  const { operadorEstacao, filialAtiva, token, bloquearEstacao } = useAuth();

  // Módulo / Aba Ativa do Painel de Venda (Separação estrita dos módulos conforme solicitação)
  const [abaAtiva, setAbaAtiva] = useState<OpcaoMenuPainelVenda>('pre-venda');

  // Estados de Pesquisa
  const [termoBusca, setTermoBusca] = useState<string>('');
  const modoBusca: SearchMode = 'NAME';
  const [indiceSelecionado, setIndiceSelecionado] = useState<number>(0);
  const inputBuscaRef = useRef<HTMLInputElement>(null);

  // Estados do Medicamento Fixado e Sugestões Intercambiáveis
  const [medicamentoFixado, setMedicamentoFixado] = useState<MedicamentoDemonstrativo | null>(null);
  const [indiceFocadoSugestao, setIndiceFocadoSugestao] = useState<number>(-1);

  // Estados da Sacola de Atendimento
  const [sacola, setSacola] = useState<CartItemBalcao[]>([]);
  const [descontoGlobal, setDescontoGlobal] = useState<number>(0);

  // Estados do Modo de Exclusão Interativo (F8)
  const [modoExclusaoSacola, setModoExclusaoSacola] = useState<boolean>(false);
  const [indiceItemExclusao, setIndiceItemExclusao] = useState<number>(0);
  const [itemExclusaoConfirmando, setItemExclusaoConfirmando] = useState<CartItemBalcao | null>(null);

  // Identificação do Cliente
  const [cliente, setCliente] = useState<CustomerInfo>({
    name: 'CONSUMIDOR FINAL',
    cpf: '',
    convenio: 'À VISTA / PARTICULAR',
  });

  // Estados dos Modais Operacionais
  const [modalClienteAberto, setModalClienteAberto] = useState<boolean>(false);
  const [modalDescontoAberto, setModalDescontoAberto] = useState<boolean>(false);
  const [modalPreVendasAberto, setModalPreVendasAberto] = useState<boolean>(false);
  const [modalOpcoesAberto, setModalOpcoesAberto] = useState<boolean>(false);
  const [modalVendedorAberto, setModalVendedorAberto] = useState<boolean>(false);
  const [comandaConcluida, setComandaConcluida] = useState<PreVendaDemo | null>(null);

  // Memória da última pré-venda salva e controle de debounce no F2
  const [ultimaPreVendaCriada, setUltimaPreVendaCriada] = useState<PreVendaDemo | null>(null);
  const [preVendaEmEdicao, setPreVendaEmEdicao] = useState<PreVendaDemo | null>(null);
  const [acaoVendedorPendente, setAcaoVendedorPendente] = useState<'SALVAR' | 'IMPRIMIR'>('SALVAR');
  const salvandoPreVendaRef = useRef<boolean>(false);

  // Fila de Pré-vendas — espelho do PostgreSQL (a API é a fonte de verdade)
  const [listaPreVendas, setListaPreVendas] = useState<PreVendaDemo[]>([]);
  const [salvandoPreVenda, setSalvandoPreVenda] = useState<boolean>(false);
  const [erroPersistencia, setErroPersistencia] = useState<string | null>(null);

  // Extração do multiplicador de quantidade (ex: 3*ome -> mult: 3, query: ome)
  const { multiplier, query: queryLimpa } = useMemo(
    () => DemoCatalogService.extractMultiplier(termoBusca),
    [termoBusca],
  );

  // Medicamentos ocultos até que uma busca seja realizada (conforme solicitação do proprietário)
  const temBuscaAtiva = queryLimpa.trim().length > 0;

  // Resultados reais do PostgreSQL (fonte oficial quando a estação está autenticada)
  const [produtosApi, setProdutosApi] = useState<MedicamentoDemonstrativo[]>([]);
  const [buscandoProdutosApi, setBuscandoProdutosApi] = useState<boolean>(false);
  const [erroBuscaProdutosApi, setErroBuscaProdutosApi] = useState<string | null>(null);

  // Consulta o catálogo real da empresa/filial autenticada sempre que o termo mudar.
  // Sem token, mantém apenas o catálogo demonstrativo para navegação offline.
  useEffect(() => {
    if (!temBuscaAtiva || !token) {
      setProdutosApi([]);
      setErroBuscaProdutosApi(null);
      setBuscandoProdutosApi(false);
      return;
    }

    let cancelado = false;
    setBuscandoProdutosApi(true);
    setErroBuscaProdutosApi(null);

    PreVendasApiService.pesquisarProdutosBalcao(queryLimpa, token)
      .then((produtos) => {
        if (!cancelado) {
          setProdutosApi(produtos);
        }
      })
      .catch((erro) => {
        if (cancelado) return;
        setProdutosApi([]);
        setErroBuscaProdutosApi(
          erro instanceof Error
            ? erro.message
            : 'Falha ao pesquisar produtos no banco de dados.',
        );
      })
      .finally(() => {
        if (!cancelado) {
          setBuscandoProdutosApi(false);
        }
      });

    return () => {
      cancelado = true;
    };
  }, [temBuscaAtiva, queryLimpa, token]);

  // Com backend conectado, apenas produtos reais são sugeridos; o catálogo
  // demonstrativo fica restrito ao modo não autenticado.
  const medicamentosFiltrados = useMemo(
    () => {
      if (!temBuscaAtiva) return [];
      if (token) return produtosApi;
      return DemoCatalogService.filterMedications(queryLimpa, modoBusca, false);
    },
    [temBuscaAtiva, queryLimpa, modoBusca, token, produtosApi],
  );

  // Sugestões Intercambiáveis calculadas para o produto fixado
  const sugestoesIntercambiaveis = useMemo(() => {
    if (!medicamentoFixado) return [];
    return DemoCatalogService.buildOrderedThreeSuggestions(medicamentoFixado);
  }, [medicamentoFixado]);

  // Cálculos dos Totalizadores da Sacola
  const totaisSacola: CartTotals = useMemo(() => {
    let subtotalBruto = 0;
    let totalVolumes = 0;

    for (const item of sacola) {
      subtotalBruto += item.subtotal;
      totalVolumes += item.quantity;
    }

    const totalDesconto = Math.min(descontoGlobal, subtotalBruto);
    const totalLiquido = Math.max(0, subtotalBruto - totalDesconto);

    return {
      distinctItems: sacola.length,
      totalVolumes,
      subtotalBruto,
      discountTotal: totalDesconto,
      totalLiquido,
    };
  }, [sacola, descontoGlobal]);

  // Foco inicial no campo de busca ao montar
  useEffect(() => {
    inputBuscaRef.current?.focus();
  }, []);

  // Carrega a fila real do PostgreSQL (tratando falhas silenciosamente no console para manter a interface limpa)
  const carregarPreVendas = useCallback(async (tokenSobrescrito?: string) => {
    try {
      const tokenEfetivo = tokenSobrescrito !== undefined ? tokenSobrescrito : token;
      const preVendas = await PreVendasApiService.listarPreVendas(undefined, tokenEfetivo);
      setListaPreVendas(preVendas);
      setErroPersistencia(null);
    } catch (erro) {
      setListaPreVendas([]);
      console.error('[FARMAPRO BALCÃO] Falha ao sincronizar fila de pré-vendas:', erro);
    }
  }, [token]);

  // Recupera a fila ao abrir/recarregar a aplicação
  useEffect(() => {
    void carregarPreVendas();
  }, [carregarPreVendas]);

  // Ajusta o índice selecionado quando a lista de busca mudar
  useEffect(() => {
    setIndiceSelecionado(0);
  }, [medicamentosFiltrados.length, termoBusca]);

  // Helper para verificar se há algum modal aberto
  const isAnyModalOpen = useCallback(() => {
    return (
      modalClienteAberto ||
      modalDescontoAberto ||
      modalPreVendasAberto ||
      modalOpcoesAberto ||
      modalVendedorAberto ||
      itemExclusaoConfirmando !== null ||
      comandaConcluida !== null
    );
  }, [
    modalClienteAberto,
    modalDescontoAberto,
    modalPreVendasAberto,
    modalOpcoesAberto,
    modalVendedorAberto,
    itemExclusaoConfirmando,
    comandaConcluida,
  ]);

  // Fixar medicamento
  const handleFixarMedicamento = (med: MedicamentoDemonstrativo) => {
    setModoExclusaoSacola(false);
    setMedicamentoFixado(med);
    setIndiceFocadoSugestao(-1);
  };

  // Destravar medicamento e retornar imediatamente à pesquisa preservando o texto e posição (Seção 5)
  const handleDestravarMedicamento = () => {
    setMedicamentoFixado(null);
    setIndiceFocadoSugestao(-1);
    setTimeout(() => {
      if (inputBuscaRef.current) {
        inputBuscaRef.current.focus();
        const len = inputBuscaRef.current.value.length;
        inputBuscaRef.current.setSelectionRange(len, len);
      }
    }, 40);
  };

  // Adicionar produto à sacola (2º Enter ou clique)
  const handleAdicionarProdutoSacola = (med: MedicamentoDemonstrativo, qtd = multiplier) => {
    const quantidadeValida = Math.max(1, qtd);

    setSacola(prev => {
      const idxExistente = prev.findIndex(item => item.medication.id === med.id);
      let novoItem: CartItemBalcao;

      if (idxExistente >= 0) {
        const itemExistente = prev[idxExistente]!;
        const novaQtd = itemExistente.quantity + quantidadeValida;
        const subtotal = Math.max(0, novaQtd * itemExistente.unitPrice - itemExistente.discount);
        novoItem = {
          ...itemExistente,
          quantity: novaQtd,
          subtotal,
        };
        // Reposiciona o medicamento existente no topo da sacola
        const outrosItens = prev.filter((_, i) => i !== idxExistente);
        const listaAtualizada = [novoItem, ...outrosItens];
        return listaAtualizada.map((item, index) => ({
          ...item,
          numeroSequencial: listaAtualizada.length - index,
        }));
      } else {
        // Novo produto distinto recebe o próximo número sequencial de inclusão (#N no topo até #1 na base)
        novoItem = {
          produtoId: med.produtoId,
          medication: med,
          quantity: quantidadeValida,
          unitPrice: med.preco,
          discount: 0,
          subtotal: med.preco * quantidadeValida,
          numeroSequencial: prev.length + 1,
        };
        const listaAtualizada = [novoItem, ...prev];
        return listaAtualizada.map((item, index) => ({
          ...item,
          numeroSequencial: listaAtualizada.length - index,
        }));
      }
    });

    setMedicamentoFixado(null);
    setTermoBusca('');
    setModoExclusaoSacola(false);
    setTimeout(() => {
      inputBuscaRef.current?.focus();
    }, 50);
  };

  // Alterar diretamente a quantidade de um item na sacola (coluna QTD)
  const handleAlterarQuantidadeSacola = (idx: number, novaQtd: number) => {
    setSacola(prev => {
      if (idx < 0 || idx >= prev.length) return prev;
      const itemAtual = prev[idx];
      if (!itemAtual) return prev;

      // Validação de número inteiro positivo (mínimo 1 unidade)
      const qtdValida = Math.max(1, Math.floor(novaQtd));

      // Validação de estoque disponível no cadastro demonstrativo
      let qtdFinal = qtdValida;
      if (itemAtual.medication.saldo && qtdValida > itemAtual.medication.saldo) {
        alert(
          `Aviso: A quantidade informada (${qtdValida}) supera o saldo em estoque (${itemAtual.medication.saldo} un). Ajustado para o saldo máximo.`
        );
        qtdFinal = itemAtual.medication.saldo;
      }

      // Preservação rigorosa dos descontos unitários e cálculo imediato do novo subtotal
      const novoSubtotal = Math.max(0, qtdFinal * itemAtual.unitPrice - (itemAtual.discount || 0));

      const atualizado: CartItemBalcao = {
        ...itemAtual,
        quantity: qtdFinal,
        subtotal: novoSubtotal,
      };

      const novaSacola = [...prev];
      novaSacola[idx] = atualizado;
      return novaSacola;
    });
  };

  // Iniciar exclusão de item por índice
  const handleAbrirConfirmarExclusao = (idx: number) => {
    const item = sacola[idx];
    if (item) {
      setIndiceItemExclusao(idx);
      setItemExclusaoConfirmando(item);
    }
  };

  // Confirmação SIM no modal de exclusão
  const handleConfirmarExclusaoItem = () => {
    if (itemExclusaoConfirmando) {
      setSacola(prev => {
        const filtrada = prev.filter((_, i) => i !== indiceItemExclusao);
        // Re-estabelece a ordem da numeração sequencial contínua (#N até #1 sem lacunas)
        return filtrada.map((item, index) => ({
          ...item,
          numeroSequencial: filtrada.length - index,
        }));
      });
      setItemExclusaoConfirmando(null);
      setModoExclusaoSacola(false);
      setTimeout(() => {
        inputBuscaRef.current?.focus();
      }, 50);
    }
  };

  // Cancelamento NÃO / ESC no modal de exclusão
  const handleCancelarExclusaoItem = () => {
    setItemExclusaoConfirmando(null);
    inputBuscaRef.current?.focus();
  };

  // Alternar modo de exclusão (F8)
  const handleAtivarModoExclusao = () => {
    if (sacola.length === 0) {
      alert('A sacola está vazia. Não há produtos para selecionar ou excluir.');
      return;
    }
    setModoExclusaoSacola(prev => {
      const proximo = !prev;
      if (proximo) {
        setIndiceItemExclusao(0);
      }
      return proximo;
    });
  };

  // Iniciar criação de pré-venda (F2): valida sacola e abre modal simplificado de identificação do vendedor
  const handleIniciarSalvarPreVenda = () => {
    if (salvandoPreVendaRef.current) return;
    if (sacola.length === 0) {
      alert('A sacola está vazia. Não é possível criar uma pré-venda sem itens.');
      return;
    }
    setAcaoVendedorPendente('SALVAR');
    setModoExclusaoSacola(false);
    setModalVendedorAberto(true);
  };

  // Imprimir Pré-venda (F3) — Imprime exclusivamente a comanda já salva, sem duplicar registros (Seção 8)
  const handleImprimirPreVenda = () => {
    if (comandaConcluida) {
      window.print();
      return;
    }

    const preVendaAlvo = ultimaPreVendaCriada || (listaPreVendas.length > 0 ? listaPreVendas[0] : null);
    if (preVendaAlvo) {
      setComandaConcluida(preVendaAlvo);
      setTimeout(() => {
        window.print();
      }, 150);
    } else {
      alert('Nenhuma pré-venda salva para imprimir. Inicie o salvamento utilizando F2.');
    }
  };

  // Confirmação final após validação do vendedor (2º Enter no modal).
  // A operação só é dada como concluída depois da confirmação real da API/PostgreSQL.
  const handleConfirmarVendedorPreVenda = async (vendedor: VendedorResponsavel) => {
    if (salvandoPreVendaRef.current || salvandoPreVenda) return;
    salvandoPreVendaRef.current = true;
    setSalvandoPreVenda(true);
    setErroPersistencia(null);

    try {
      const criadoPor = {
        id: operadorEstacao?.id,
        nome: operadorEstacao?.nome
          ? `${operadorEstacao.nome} (${operadorEstacao.matricula || 'Balcão'})`
          : 'Operador Balcão',
      };
      const vendedorDados = { matricula: vendedor.matricula, nome: vendedor.nome };

      let preVendaFinal: PreVendaDemo;

      if (preVendaEmEdicao) {
        preVendaFinal = await PreVendasApiService.atualizarPreVenda(
          preVendaEmEdicao.id,
          sacola,
          totaisSacola,
          cliente,
          vendedorDados,
          criadoPor,
          token,
        );
        setPreVendaEmEdicao(null);
      } else {
        preVendaFinal = await PreVendasApiService.salvarPreVenda(
          sacola,
          totaisSacola,
          cliente,
          vendedorDados,
          criadoPor,
          token,
        );
      }

      const preVendaComOperador: PreVendaDemo = {
        ...preVendaFinal,
        vendedorMatricula: preVendaFinal.vendedorMatricula || vendedorDados.matricula,
        vendedorNome: preVendaFinal.vendedorNome || vendedorDados.nome,
        attendantName: preVendaFinal.attendantName || vendedorDados.nome,
        criadoPorNome: criadoPor.nome,
      };

      // Fecha o modal APENAS após persistência real confirmada no PostgreSQL
      setModalVendedorAberto(false);

      setUltimaPreVendaCriada(preVendaComOperador);
      setComandaConcluida(preVendaComOperador);
      setSacola([]);
      setDescontoGlobal(0);
      setModoExclusaoSacola(false);
      setCliente({ name: 'Consumidor Final', cpf: '', convenio: 'NENHUM' });

      // Entra na aba de Pré-Vendas após salvar
      setAbaAtiva('pre-venda');

      // Sincroniza a fila com o banco (não com estado local/mock)
      await carregarPreVendas();

      // Conclui a operação e inicia automaticamente a impressão da pré-venda (Seção 7)
      setTimeout(() => {
        window.print();
      }, 250);
    } catch (erro) {
      const mensagem =
        erro instanceof PreVendaApiError
          ? erro.message
          : erro instanceof Error
            ? erro.message
            : 'Falha desconhecida ao salvar a pré-venda.';
      setErroPersistencia(mensagem);
      // Preserva a sacola e a edição: nada foi gravado, então nada pode ser confirmado.
      // A mensagem de erro é exibida exclusivamente dentro do modal de identificação do vendedor.
    } finally {
      salvandoPreVendaRef.current = false;
      setSalvandoPreVenda(false);
      setAcaoVendedorPendente('SALVAR');
    }
  };

  // Carregar Pré-venda selecionada na Sacola para Edição
  const handleCarregarPreVendaNaSacola = (pv: PreVendaDemo) => {
    setSacola(
      pv.items.map((it, idx) => ({
        ...it,
        numeroSequencial: pv.items.length - idx,
      })),
    );
    setCliente({ ...pv.customer });
    setDescontoGlobal(pv.discount || 0);
    setPreVendaEmEdicao(pv);
    setAbaAtiva('pre-venda');
    setModalPreVendasAberto(false);
    setTimeout(() => {
      inputBuscaRef.current?.focus();
    }, 50);
  };

  // Descartar Edição e voltar a sacola limpa
  const handleDescartarEdicaoPreVenda = () => {
    if (preVendaEmEdicao) {
      setPreVendaEmEdicao(null);
    }
    setSacola([]);
    setDescontoGlobal(0);
    setModoExclusaoSacola(false);
    setCliente({ name: 'Consumidor Final', cpf: '', convenio: 'NENHUM' });
    setTimeout(() => {
      inputBuscaRef.current?.focus();
    }, 50);
  };

  // Cancelar ou Excluir pré-venda da fila (somente após confirmação do PostgreSQL)
  const handleCancelarPreVenda = async (id: string) => {
    try {
      await PreVendasApiService.excluirPreVenda(id, token);
      await carregarPreVendas();
    } catch (erro) {
      const mensagem =
        erro instanceof Error ? erro.message : 'Falha ao excluir a pré-venda.';
      setErroPersistencia(mensagem);
      window.alert(`ATENÇÃO: a pré-venda NÃO foi excluída.\n\n${mensagem}`);
    }
  };

  // Event Listener Global de Atalhos de Teclado
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 0. Tecla ESC em abas secundárias retorna diretamente para a Pré-venda / Balcão
      if (abaAtiva !== 'pre-venda') {
        if (e.key === 'Escape') {
          e.preventDefault();
          setAbaAtiva('pre-venda');
          setTimeout(() => inputBuscaRef.current?.focus(), 50);
        }
        return;
      }

      // 1. Atalho Ctrl+D / Cmd+D para Desconto
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setModoExclusaoSacola(false);
        setModalDescontoAberto(true);
        return;
      }

      // 2. Tecla ESC: Sempre retorna para a pesquisa de medicamentos
      if (e.key === 'Escape') {
        e.preventDefault();
        setItemExclusaoConfirmando(null);
        setModalClienteAberto(false);
        setModalDescontoAberto(false);
        setModalPreVendasAberto(false);
        setModalOpcoesAberto(false);
        setModalVendedorAberto(false);
        setComandaConcluida(null);
        setModoExclusaoSacola(false);
        inputBuscaRef.current?.focus();
        return;
      }

      // 3. F1: Focar pesquisa
      if (e.key === 'F1') {
        e.preventDefault();
        setModoExclusaoSacola(false);
        setModalClienteAberto(false);
        setModalDescontoAberto(false);
        setModalPreVendasAberto(false);
        setModalOpcoesAberto(false);
        setModalVendedorAberto(false);
        inputBuscaRef.current?.focus();
        return;
      }

      // 4. F2: Salvar Pré-Venda
      if (e.key === 'F2') {
        e.preventDefault();
        handleIniciarSalvarPreVenda();
        return;
      }

      // 5. F3: Imprimir Pré-Venda
      if (e.key === 'F3') {
        e.preventDefault();
        handleImprimirPreVenda();
        return;
      }

      // 6. F4: Abrir fila e histórico de pré-vendas
      if (e.key === 'F4') {
        e.preventDefault();
        setModoExclusaoSacola(false);
        setModalPreVendasAberto(true);
        return;
      }

      // 7. F8: Selecionar e excluir produto da sacola
      if (e.key === 'F8') {
        e.preventDefault();
        handleAtivarModoExclusao();
        return;
      }

      // 8. F10: Identificar Cliente
      if (e.key === 'F10') {
        e.preventDefault();
        setModoExclusaoSacola(false);
        setModalClienteAberto(true);
        return;
      }

      // 10. Ações de Teclado sem nenhum modal aberto
      if (!isAnyModalOpen()) {
        // Se estiver no Modo de Exclusão Interativo (F8)
        if (modoExclusaoSacola) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (sacola.length > 0) {
              setIndiceItemExclusao(prev => (prev < sacola.length - 1 ? prev + 1 : 0));
            }
            return;
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (sacola.length > 0) {
              setIndiceItemExclusao(prev => (prev > 0 ? prev - 1 : sacola.length - 1));
            }
            return;
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (sacola[indiceItemExclusao]) {
              handleAbrirConfirmarExclusao(indiceItemExclusao);
            }
            return;
          }
        }

        // Navegação Padrão na Pesquisa e Fixação de Medicamentos
        if (medicamentoFixado === null) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (medicamentosFiltrados.length > 0) {
              setIndiceSelecionado(prev =>
                prev < medicamentosFiltrados.length - 1 ? prev + 1 : prev,
              );
            }
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (medicamentosFiltrados.length > 0) {
              setIndiceSelecionado(prev => (prev > 0 ? prev - 1 : 0));
            }
          } else if (e.key === 'Enter') {
            // 1º ENTER: Fixar o medicamento selecionado na tabela
            const selecionado = medicamentosFiltrados[indiceSelecionado];
            if (selecionado) {
              e.preventDefault();
              handleFixarMedicamento(selecionado);
            }
          }
        } else {
          // Quando já há um produto fixado
          if (e.key === 'Enter') {
            // 2º ENTER: Confirma a inclusão do produto fixado na sacola
            e.preventDefault();
            handleAdicionarProdutoSacola(medicamentoFixado, multiplier);
          } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            // Setas esquerda/direita alternam entre as sugestões intercambiáveis (R/S/G)
            if (sugestoesIntercambiaveis.length > 0) {
              e.preventDefault();
              const delta = e.key === 'ArrowRight' ? 1 : -1;
              const novoIndice =
                indiceFocadoSugestao === -1
                  ? 0
                  : (indiceFocadoSugestao + delta + sugestoesIntercambiaveis.length) %
                    sugestoesIntercambiaveis.length;
              setIndiceFocadoSugestao(novoIndice);
              const novaSug = sugestoesIntercambiaveis[novoIndice];
              if (novaSug) {
                setMedicamentoFixado(novaSug);
              }
            }
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    abaAtiva,
    medicamentoFixado,
    medicamentosFiltrados,
    indiceSelecionado,
    indiceFocadoSugestao,
    sugestoesIntercambiaveis,
    multiplier,
    sacola,
    termoBusca,
    modoExclusaoSacola,
    indiceItemExclusao,
    itemExclusaoConfirmando,
    comandaConcluida,
    ultimaPreVendaCriada,
    listaPreVendas,
    isAnyModalOpen,
  ]);

  return (
    <div className="h-screen max-h-screen bg-slate-100/70 flex flex-col font-sans select-none text-slate-800 overflow-hidden">
      {/* 1. Barra Superior Oficial com Logo FarmaPro, Filial, Data/Hora, Ativo, Operador, Tela Cheia, Ajuda e Menu Hambúrguer */}
      <PainelVendaHeader
        operadorEstacao={operadorEstacao}
        filialNome={
          operadorEstacao?.filialNome
            ? operadorEstacao.filialCodigo
              ? `${operadorEstacao.filialNome} (${operadorEstacao.filialCodigo})`
              : operadorEstacao.filialNome
            : filialAtiva
              ? filialAtiva.codigoFilial
                ? `${filialAtiva.nome} (${filialAtiva.codigoFilial})`
                : filialAtiva.nome
              : 'Filial não identificada'
        }
        contadorPreVendas={listaPreVendas.filter(pv => pv.status === 'PENDING_CASHIER').length}
        abaAtiva={abaAtiva}
        aoSelecionarOpcaoMenu={(opcao) => {
          if (opcao === 'sair') {
            if (aoSair) aoSair();
          } else if (opcao === 'pre-venda') {
            setModalPreVendasAberto(true);
          } else {
            setAbaAtiva(opcao);
          }
        }}
        aoAbrirAtalhos={() => setModalOpcoesAberto(true)}
        aoTrocarUsuario={aoTrocarUsuario}
        aoBloquearEstacao={aoBloquearEstacao || (() => bloquearEstacao(false))}
        aoSair={aoSair}
      />

      {/* 2. Área Central de Conteúdo por Módulo (Sem barra horizontal secundária) */}
      {abaAtiva === 'pre-venda' ? (
        <main className="flex-1 p-2 sm:p-2.5 max-w-full w-full mx-auto grid grid-cols-1 lg:grid-cols-5 xl:grid-cols-[65fr_35fr] gap-2.5 lg:gap-0 items-stretch min-h-0 overflow-hidden">
          {/* Lado Esquerdo: Pesquisa, Ficha Técnica Completa ou Tabela de Resultados (65% em xl) */}
          <section className="lg:col-span-3 xl:col-span-1 flex flex-col min-w-0 h-full overflow-hidden space-y-2">
          {/* Caixa de Pesquisa Full-Width (Preserva exatamente o texto digitado) */}
          <ProductSearch
            termoBusca={termoBusca}
            aoMudarBusca={val => setTermoBusca(val)}
            aoLimparBusca={() => {
              setTermoBusca('');
              inputBuscaRef.current?.focus();
            }}
            multiplicadorPendente={multiplier}
            inputRef={inputBuscaRef}
            totalResultados={medicamentosFiltrados.length}
          />

          {temBuscaAtiva && buscandoProdutosApi && (
            <p className="px-1 text-[11px] font-medium text-slate-500">
              Consultando produtos no banco de dados...
            </p>
          )}
          {temBuscaAtiva && !buscandoProdutosApi && erroBuscaProdutosApi && (
            <p className="px-1 text-[11px] font-medium text-amber-700 line-clamp-2" title={erroBuscaProdutosApi}>
              {erroBuscaProdutosApi}
            </p>
          )}

          {/* Transição entre Ficha Completa, Logo FarmaPro (Sem Busca) e Tabela de Resultados (Com Busca) */}
          {medicamentoFixado ? (
            <div className="flex-1 min-h-0 flex flex-col justify-between gap-2 overflow-hidden animate-in fade-in duration-150">
              {/* Ficha Completa com Fotografia e Dados Técnicos (Exato à Imagem 2) */}
              <PinnedProductDetails
                medicamento={medicamentoFixado}
                aoDestravar={handleDestravarMedicamento}
                aoConfirmarSacola={qtd =>
                  handleAdicionarProdutoSacola(medicamentoFixado, qtd)
                }
                quantidadeInicial={multiplier > 0 ? multiplier : 1}
              />

              {/* Sugestões Intercambiáveis (R -> S -> G) com Altura Reduzida (Exato à Imagem 2) */}
              <InterchangeableSuggestions
                sugestoes={sugestoesIntercambiaveis}
                medicamentoFixado={medicamentoFixado}
                aoSelecionarSugestao={sug => handleFixarMedicamento(sug)}
                indiceFocadoSugestao={indiceFocadoSugestao}
              />
            </div>
          ) : !temBuscaAtiva ? (
            /* Espaço Central Oculto sem Pesquisa: Logo FarmaPro e Instruções de Atendimento */
            <BalcaoEmptySearchState
              aoSelecionarSugestao={termo => {
                setTermoBusca(termo);
                setTimeout(() => {
                  inputBuscaRef.current?.focus();
                }, 30);
              }}
            />
          ) : (
            /* Tabela de Resultados da Pesquisa com Rolagem Vertical Interna Própria */
            <ProductResultsTable
              medicamentos={medicamentosFiltrados}
              indiceSelecionado={indiceSelecionado}
              aoSelecionarIndice={idx => setIndiceSelecionado(idx)}
              aoFixarMedicamento={med => handleFixarMedicamento(med)}
              medicamentoFixadoId={null}
            />
          )}
        </section>

        {/* Lado Direito: Sacola de Atendimento / Pré-Venda (35% em xl) */}
        <aside className="lg:col-span-2 xl:col-span-1 flex flex-col min-w-0 h-full overflow-hidden">
          <AttendanceCart
            itens={sacola}
            totais={totaisSacola}
            cliente={cliente}
            preVendaEmEdicao={preVendaEmEdicao}
            aoDescartarEdicaoPreVenda={handleDescartarEdicaoPreVenda}
            aoRemoverItem={handleAbrirConfirmarExclusao}
            aoAlterarQuantidade={handleAlterarQuantidadeSacola}
            aoLimparSacola={() => {
              if (confirm('Deseja limpar todos os itens da sacola?')) {
                setSacola([]);
                setDescontoGlobal(0);
                setModoExclusaoSacola(false);
              }
            }}
            aoSalvarPreVenda={handleIniciarSalvarPreVenda}
            aoImprimirPreVenda={handleImprimirPreVenda}
            temUltimaPreVenda={!!ultimaPreVendaCriada || !!comandaConcluida}
            aoAbrirCliente={() => setModalClienteAberto(true)}
            aoAbrirDesconto={() => setModalDescontoAberto(true)}
            modoExclusao={modoExclusaoSacola}
            indiceItemExclusao={indiceItemExclusao}
            aoAlternarModoExclusao={handleAtivarModoExclusao}
            aoSelecionarIndiceExclusao={idx => setIndiceItemExclusao(idx)}
            aoConfirmarExclusaoItem={handleAbrirConfirmarExclusao}
          />
        </aside>
      </main>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto bg-slate-100/70 p-3 sm:p-5">
          {/* Botão de Retorno Rápido ao Balcão / Pré-venda */}
          <div className="max-w-6xl mx-auto mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setAbaAtiva('pre-venda');
                setTimeout(() => inputBuscaRef.current?.focus(), 50);
              }}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 hover:text-blue-700 text-xs font-bold shadow-2xs transition-colors cursor-pointer"
            >
              <kbd className="bg-slate-100 text-slate-600 font-mono text-[10px] px-1.5 py-0.5 rounded border border-slate-300">
                ESC
              </kbd>
              <span>Voltar ao Balcão / Pré-Venda</span>
            </button>
          </div>

          {abaAtiva === 'cadastrar-cliente' && (
            <CadastrarClienteView
              aoClienteCadastrado={(c) => {
                setCliente({
                  name: `${c.nome} ${c.sobrenome}`,
                  cpf: c.cpfFormatado,
                  convenio: 'PARTICULAR',
                });
                setAbaAtiva('pre-venda');
                setTimeout(() => inputBuscaRef.current?.focus(), 50);
              }}
              aoVoltarPreVenda={() => {
                setAbaAtiva('pre-venda');
                setTimeout(() => inputBuscaRef.current?.focus(), 50);
              }}
            />
          )}

          {abaAtiva === 'historico-compra' && (
            <HistoricoComprasView
              cpfInicial={cliente.cpf || '123.456.789-10'}
              aoIrParaCadastro={() => setAbaAtiva('cadastrar-cliente')}
            />
          )}

          {abaAtiva === 'relatorios' && (
            <RelatorioVendasDiaView
              aoVoltarPreVenda={() => {
                setAbaAtiva('pre-venda');
                setTimeout(() => inputBuscaRef.current?.focus(), 50);
              }}
            />
          )}

          {(abaAtiva === 'troca' || abaAtiva === 'devolucao' || abaAtiva === 'consulta-troca') && (
            <TrocaDevolucaoView
              aoVoltarPreVenda={() => {
                setAbaAtiva('pre-venda');
                setTimeout(() => inputBuscaRef.current?.focus(), 50);
              }}
            />
          )}

          {abaAtiva === 'pesquisa-receita' && (
            <PesquisaReceitaView
              aoVoltarPreVenda={() => {
                setAbaAtiva('pre-venda');
                setTimeout(() => inputBuscaRef.current?.focus(), 50);
              }}
            />
          )}
        </div>
      )}

      {/* 3. Barra Inferior Oficial Fixa (Identidade Cromática Azul Idêntica à Barra Superior) */}
      <BalcaoFooterShortcuts isEdicaoAtiva={!!preVendaEmEdicao} />

      {/* 3. Modais Operacionais Independentes */}
      <IdentificarVendedorModal
        aberto={modalVendedorAberto}
        acao={acaoVendedorPendente}
        salvando={salvandoPreVenda}
        erroSalvamento={erroPersistencia}
        matriculaInicial={operadorEstacao?.matricula || ''}
        operadorAutenticado={
          operadorEstacao
            ? {
                id: operadorEstacao.id,
                matricula: operadorEstacao.matricula,
                nome: operadorEstacao.nome,
                cargoNome: operadorEstacao.cargo || operadorEstacao.cargoNome || operadorEstacao.nivelAcesso,
              }
            : null
        }
        aoConfirmar={handleConfirmarVendedorPreVenda}
        aoFechar={() => {
          if (!salvandoPreVenda) {
            setModalVendedorAberto(false);
            setAcaoVendedorPendente('SALVAR');
            inputBuscaRef.current?.focus();
          }
        }}
      />

      <ConfirmarExclusaoModal
        aberto={itemExclusaoConfirmando !== null}
        item={itemExclusaoConfirmando}
        aoConfirmar={handleConfirmarExclusaoItem}
        aoCancelar={handleCancelarExclusaoItem}
      />

      <CustomerModal
        aberto={modalClienteAberto}
        clienteAtual={cliente}
        aoSalvar={novoCliente => setCliente(novoCliente)}
        aoFechar={() => {
          setModalClienteAberto(false);
          inputBuscaRef.current?.focus();
        }}
      />

      <DiscountModal
        aberto={modalDescontoAberto}
        subtotalBruto={totaisSacola.subtotalBruto}
        descontoAtual={descontoGlobal}
        aoAplicarDesconto={val => setDescontoGlobal(val)}
        aoFechar={() => {
          setModalDescontoAberto(false);
          inputBuscaRef.current?.focus();
        }}
      />

      <PreSalesModal
        aberto={modalPreVendasAberto}
        preVendas={listaPreVendas}
        temSacolaAtiva={sacola.length > 0}
        aoCarregarPreVendaNaSacola={handleCarregarPreVendaNaSacola}
        aoCancelarPreVenda={handleCancelarPreVenda}
        aoExcluirPreVenda={handleCancelarPreVenda}
        aoImprimirPreVenda={pv => {
          setModalPreVendasAberto(false);
          setComandaConcluida(pv);
          setTimeout(() => {
            window.print();
          }, 150);
        }}
        aoFechar={() => {
          setModalPreVendasAberto(false);
          inputBuscaRef.current?.focus();
        }}
      />

      <BalcaoOptionsModal
        aberto={modalOpcoesAberto}
        aoRecarregarFila={() => {
          void carregarPreVendas();
        }}
        aoFechar={() => {
          setModalOpcoesAberto(false);
          inputBuscaRef.current?.focus();
        }}
      />

      <ComprovantePreVendaModal
        preVenda={comandaConcluida}
        aoFechar={() => {
          setComandaConcluida(null);
          inputBuscaRef.current?.focus();
        }}
      />
    </div>
  );
};
