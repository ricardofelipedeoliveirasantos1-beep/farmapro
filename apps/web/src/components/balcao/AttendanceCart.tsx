import React, { useRef, useEffect, useMemo } from 'react';
import {
  CartItemBalcao,
  CartTotals,
  CustomerInfo,
  PreVendaDemo,
} from '../../types/balcao.js';
import {
  ShoppingCart,
  User,
  Trash2,
  ShoppingBag,
  Layers,
  Coins,
  AlertTriangle,
  X,
  Edit3,
  Minus,
  Plus,
} from 'lucide-react';

export interface ItemSacolaOrdenado {
  item: CartItemBalcao;
  indiceOriginal: number;
  numeroExibicao: number;
}

/**
 * Ordena os itens da sacola em ordem decrescente (último item adicionado sempre no topo)
 * preservando a numeração sequencial original (#N no topo até #1 na base) e o índice de origem.
 */
export function ordenarItensSacolaMaisRecenteNoTopo(
  itens: CartItemBalcao[],
): ItemSacolaOrdenado[] {
  if (itens.length === 0) return [];

  const comNumeros = itens.map((item, idx) => ({
    item,
    indiceOriginal: idx,
    numero: item.numeroSequencial,
  }));

  const possuiSequencialExplicito = comNumeros.every(
    (entry) => typeof entry.numero === 'number' && Number.isFinite(entry.numero),
  );

  if (possuiSequencialExplicito) {
    return [...comNumeros]
      .sort((a, b) => (b.numero as number) - (a.numero as number))
      .map((entry) => ({
        item: entry.item,
        indiceOriginal: entry.indiceOriginal,
        numeroExibicao: entry.numero as number,
      }));
  }

  return comNumeros
    .map((entry, idx) => ({
      item: entry.item,
      indiceOriginal: entry.indiceOriginal,
      numeroExibicao: idx + 1,
    }))
    .reverse();
}

interface AttendanceCartProps {
  itens: CartItemBalcao[];
  totais: CartTotals;
  cliente: CustomerInfo;
  preVendaEmEdicao?: PreVendaDemo | null;
  aoDescartarEdicaoPreVenda?: () => void;
  aoRemoverItem?: (idx: number) => void;
  aoLimparSacola?: () => void;
  aoSalvarPreVenda: () => void;
  aoImprimirPreVenda: () => void;
  temUltimaPreVenda?: boolean;
  aoAbrirCliente: () => void;
  aoAbrirDesconto?: () => void;
  aoAlterarQuantidade?: (idx: number, novaQtd: number) => void;
  modoExclusao?: boolean;
  indiceItemExclusao?: number;
  aoAlternarModoExclusao?: () => void;
  aoSelecionarIndiceExclusao?: (idx: number) => void;
  aoConfirmarExclusaoItem?: (idx: number) => void;
}

export const AttendanceCart: React.FC<AttendanceCartProps> = ({
  itens,
  totais,
  cliente,
  preVendaEmEdicao = null,
  aoDescartarEdicaoPreVenda,
  aoAbrirCliente,
  aoAlterarQuantidade,
  modoExclusao = false,
  indiceItemExclusao = 0,
  aoAlternarModoExclusao,
  aoSelecionarIndiceExclusao,
  aoConfirmarExclusaoItem,
}) => {
  const listaRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);

  const itensOrdenados = useMemo(
    () => ordenarItensSacolaMaisRecenteNoTopo(itens),
    [itens],
  );

  const ultimoEstadoListaRef = useRef<{
    total: number;
    topoId: string | number | null;
    topoQtd: number;
  }>({
    total: itens.length,
    topoId: itensOrdenados[0]?.item.medication.id ?? null,
    topoQtd: itensOrdenados[0]?.item.quantity ?? 0,
  });

  // Rolagem automática para o topo (scrollTop = 0) ao adicionar produto ou incrementar quantidade
  useEffect(() => {
    const atualTotal = itens.length;
    const atualTopo = itensOrdenados[0]?.item;
    const atualTopoId = atualTopo?.medication.id ?? null;
    const atualTopoQtd = atualTopo?.quantity ?? 0;
    const anterior = ultimoEstadoListaRef.current;

    const itemAdicionadoOuIncrementado =
      atualTotal > anterior.total ||
      (atualTopoId !== null && atualTopoId !== anterior.topoId && atualTotal >= anterior.total) ||
      (atualTopoId !== null &&
        atualTopoId === anterior.topoId &&
        atualTopoQtd > anterior.topoQtd);

    if (!modoExclusao && itemAdicionadoOuIncrementado && listaRef.current) {
      if (typeof listaRef.current.scrollTo === 'function') {
        listaRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        listaRef.current.scrollTop = 0;
      }
    }

    ultimoEstadoListaRef.current = {
      total: atualTotal,
      topoId: atualTopoId,
      topoQtd: atualTopoQtd,
    };
  }, [itens.length, itensOrdenados, modoExclusao]);

  // Rolagem automática para acompanhar a seleção no modo F8
  useEffect(() => {
    if (modoExclusao && itemRefs.current[indiceItemExclusao]) {
      itemRefs.current[indiceItemExclusao]?.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [modoExclusao, indiceItemExclusao]);

  const formatBRL = (val: number) => {
    return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  };

  const formatPriceNum = (val: number) => {
    return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // A partir do 11º produto distinto (>= 11), a área max-h-[400px] aciona a barra lateral vertical
  const deveHabilitarRolagem = itens.length >= 11;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm flex flex-col h-full overflow-hidden select-none w-full font-sans">
      {/* 1. TOPO DA SACOLA: "SACOLA / CUPOM PRÉ-VENDA" OU "SACOLA / PRÉ-VENDA (EM EDIÇÃO)" */}
      <div className="px-3 py-2.5 bg-white border-b border-slate-100 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <ShoppingCart className="w-5 h-5 text-[#0a448d] stroke-[2.2] shrink-0" />
          <h3 className="font-black text-xs sm:text-sm tracking-wide uppercase text-slate-900 leading-none">
            {preVendaEmEdicao ? 'SACOLA / PRÉ-VENDA (EM EDIÇÃO)' : 'SACOLA / CUPOM PRÉ-VENDA'}
          </h3>
        </div>

        <div className="flex items-center gap-2">
          {preVendaEmEdicao && (
            <>
              {/* Badge Azul: Código da Pré-venda */}
              <span className="font-mono font-bold text-xs bg-[#e8f0fe] text-[#0c5fd1] px-2.5 py-1 rounded-lg border border-[#c2d7fa] shadow-2xs">
                {preVendaEmEdicao.code}
              </span>

              {/* Badge Âmbar: Em Edição */}
              <span className="font-bold text-xs bg-[#fef7e0] text-[#b06000] border border-[#fce8b2] px-2.5 py-1 rounded-lg flex items-center gap-1.5 shadow-2xs">
                <span className="w-2 h-2 rounded-full bg-[#b06000]" />
                Em edição
              </span>
            </>
          )}

          {/* Identificação do Cliente em Cápsula Azul Moderna (F10) */}
          <button
            type="button"
            onClick={aoAbrirCliente}
            className="flex items-center gap-1.5 bg-[#0a448d] hover:bg-[#08356e] text-white px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-all shadow-2xs hover:shadow-xs active:scale-98"
            title="Alterar Identificação do Cliente (F10)"
          >
            <User className="w-3.5 h-3.5 text-white/90 shrink-0" />
            <span className="truncate max-w-[130px] font-medium uppercase tracking-tight">{cliente.name}</span>
            <span className="font-mono font-bold text-[10px] bg-white/20 text-white px-1.5 py-0.5 rounded border border-white/25 leading-none">
              F10
            </span>
          </button>
        </div>
      </div>

      {/* Banner Oficial: Pré-Venda em Edição Ativa (Conforme Imagem 2 de Referência) */}
      {preVendaEmEdicao && (
        <div className="bg-[#fff8e1] border border-[#ffe082] rounded-xl p-2.5 px-3.5 mx-3 mt-2.5 mb-1 flex items-center justify-between text-xs shadow-2xs shrink-0 select-none animate-in slide-in-from-top duration-150">
          <div className="flex items-center gap-2.5 min-w-0 pr-2">
            <div className="w-7 h-7 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
              <Edit3 className="w-4 h-4 text-amber-800 shrink-0" />
            </div>
            <div className="truncate">
              <div className="font-black text-slate-900 text-xs sm:text-[13px] truncate">
                Editando Pré-venda: <strong className="font-mono">{preVendaEmEdicao.code}</strong> – {cliente.name}
              </div>
              <div className="text-[11px] text-slate-600 truncate mt-0.5 font-medium">
                Altere quantidades, adicione ou remova produtos. Ao salvar (F2), a pré-venda será atualizada.
              </div>
            </div>
          </div>
          {aoDescartarEdicaoPreVenda && (
            <button
              type="button"
              onClick={aoDescartarEdicaoPreVenda}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-red-50 text-red-600 border border-red-300 rounded-lg text-xs font-bold transition-all shadow-2xs shrink-0 cursor-pointer active:scale-98"
              title="Descartar edição e voltar ao atendimento limpo"
            >
              <X className="w-3.5 h-3.5 text-red-600" />
              <span>Descartar Edição</span>
            </button>
          )}
        </div>
      )}

      {/* 2. CABEÇALHO AZUL-MARINHO FIXO DA TABELA COM COLUNAS DEDICADAS */}
      <div className="bg-[#0a448d] px-3 py-1.5 text-white font-bold text-[11px] flex items-center justify-between shadow-xs shrink-0 select-none">
        <div className="flex items-center gap-2 flex-1 min-w-0 pr-2">
          <span className="w-10 text-center uppercase tracking-wide shrink-0">ITEM</span>
          <span className="flex-1 uppercase tracking-wide">DESCRIÇÃO</span>
        </div>
        <div className="flex items-center gap-2 font-mono shrink-0">
          <span className="w-20 text-center uppercase tracking-wide">QTD</span>
          <span className="w-14 text-right uppercase tracking-wide">UNIT</span>
          <span className="w-20 text-right uppercase tracking-wide">TOTAL</span>
          <span className="w-7 text-center"></span>
        </div>
      </div>

      {/* Faixa Informativa: Modo de Cancelar/Exclusão (F8) Ativo */}
      {modoExclusao && (
        <div className="bg-red-600 text-white px-3 py-1.5 flex items-center justify-between text-xs animate-in slide-in-from-top duration-200 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 animate-pulse" />
            <div className="truncate">
              <strong className="text-[10px] font-black uppercase tracking-wider block leading-tight">
                SELECIONE O ITEM PARA CANCELAR (F8)
              </strong>
              <span className="text-[9px] text-red-100 block truncate">
                Setas ↑/↓ selecionam • Enter confirma • ESC cancela
              </span>
            </div>
          </div>
          {aoAlternarModoExclusao && (
            <button
              type="button"
              onClick={aoAlternarModoExclusao}
              className="p-0.5 hover:bg-white/20 rounded text-white/90 hover:text-white transition-colors cursor-pointer"
              title="Cancelar modo de exclusão (ESC)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 3. LISTA DE ITENS NA SACOLA (COMPACTA PARA 10 ITENS VISÍVEIS / SCROLL A PARTIR DO 11º):
          - Ordem decrescente: último produto lançado sempre no topo (#N .. #1).
          - Altura máxima calibrada em max-h-[400px] (~10 linhas de ~38px–40px).
          - Scrollbar customizada visível (slate-400 / slate-100) acionada automaticamente a partir do 11º item. */}
      <div
        ref={listaRef}
        data-rolagem-ativa={deveHabilitarRolagem ? 'true' : 'false'}
        style={{ overflowY: 'auto' }}
        className="flex-1 min-h-0 max-h-[400px] px-2 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-400 scrollbar-track-slate-100"
      >
        {itensOrdenados.length === 0 ? (
          <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center text-slate-400 p-4">
            <ShoppingCart className="w-12 h-12 text-slate-300 mb-2 stroke-[1.5]" />
            <p className="font-bold text-sm text-slate-600">A sacola está vazia</p>
            <p className="text-xs text-slate-400 mt-1 max-w-[260px]">
              Pesquise o medicamento, defina a quantidade e adicione à sacola.
            </p>
          </div>
        ) : (
          itensOrdenados.map(({ item, indiceOriginal, numeroExibicao }) => {
            const isFocadoExclusao = modoExclusao && indiceItemExclusao === indiceOriginal;

            return (
              <div
                key={`${item.medication.id}-${numeroExibicao}-${indiceOriginal}`}
                ref={el => (itemRefs.current[indiceOriginal] = el)}
                onClick={() => {
                  if (modoExclusao) {
                    aoSelecionarIndiceExclusao?.(indiceOriginal);
                  }
                }}
                className={`py-1.5 px-1 rounded-lg transition-colors shadow-[inset_0_-1px_0_0_#f1f5f9] last:shadow-none ${isFocadoExclusao
                  ? 'bg-red-50/90 border border-red-500 shadow-2xs ring-1 ring-red-200'
                  : modoExclusao
                    ? 'hover:bg-slate-50 cursor-pointer border border-transparent'
                    : 'hover:bg-slate-50/80'
                  }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  {/* Coluna ITEM + Coluna DESCRIÇÃO compacta em 1 linha de título + 1 linha de metadados */}
                  <div className="flex items-center gap-2 flex-1 min-w-0 pr-1">
                    <span
                      className={`w-10 text-center text-[11px] font-mono font-bold px-2 py-0.5 rounded-md shrink-0 leading-none ${isFocadoExclusao
                        ? 'bg-red-600 text-white'
                        : 'bg-[#e8f1fc] text-[#0a4b9c] border border-blue-200/50'
                        }`}
                    >
                      #{numeroExibicao}
                    </span>

                    <div className="flex-1 min-w-0">
                      <h4
                        className="text-xs font-bold uppercase leading-tight truncate text-slate-900"
                        title={item.medication.descricao}
                      >
                        {item.medication.descricao}
                      </h4>
                      <div className="text-[10px] text-slate-500 font-mono leading-none truncate">
                        Cód. interno: <strong className="text-slate-600 font-semibold">{item.medication.codigoInterno}</strong> | EAN: <strong className="text-slate-600 font-semibold">{item.medication.ean}</strong>
                      </div>
                    </div>
                  </div>

                  {/* Lado Direito: QTD (- / input / +), UNIT, TOTAL, AÇÃO */}
                  <div className="flex items-center gap-2 font-mono shrink-0">
                    {/* QTD compacta inline (- / input / +) */}
                    <div className="w-20 h-6 bg-white border border-slate-300 rounded-md flex items-center overflow-hidden shrink-0 shadow-2xs">
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={e => {
                          e.stopPropagation();
                          aoAlterarQuantidade?.(indiceOriginal, Math.max(1, item.quantity - 1));
                        }}
                        disabled={item.quantity <= 1}
                        className="w-5 h-full flex items-center justify-center text-slate-500 hover:text-[#0c5fd1] hover:bg-slate-100 border-r border-slate-200 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        title="Diminuir quantidade (-1)"
                        aria-label={`Diminuir quantidade de ${item.medication.descricao}`}
                      >
                        <Minus className="w-2.5 h-2.5 stroke-[2.5]" />
                      </button>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={item.quantity}
                        onClick={e => e.stopPropagation()}
                        onChange={(e) => {
                          const apenasNum = e.target.value.replace(/\D/g, '');
                          if (apenasNum) {
                            const val = parseInt(apenasNum, 10);
                            if (val >= 1) {
                              aoAlterarQuantidade?.(indiceOriginal, val);
                            }
                          }
                        }}
                        onBlur={(e) => {
                          const val = parseInt(e.target.value, 10);
                          if (isNaN(val) || val < 1) {
                            aoAlterarQuantidade?.(indiceOriginal, 1);
                          }
                        }}
                        className="w-10 h-full bg-white text-slate-900 text-center font-bold font-mono text-xs focus:outline-none focus:bg-blue-50/40"
                        title="Clique para digitar a quantidade"
                      />
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={e => {
                          e.stopPropagation();
                          aoAlterarQuantidade?.(indiceOriginal, item.quantity + 1);
                        }}
                        className="w-5 h-full flex items-center justify-center text-slate-500 hover:text-[#0c5fd1] hover:bg-slate-100 border-l border-slate-200 cursor-pointer transition-colors"
                        title="Aumentar quantidade (+1)"
                        aria-label={`Aumentar quantidade de ${item.medication.descricao}`}
                      >
                        <Plus className="w-2.5 h-2.5 stroke-[2.5]" />
                      </button>
                    </div>

                    {/* UNIT */}
                    <span className="w-14 text-right text-slate-700 font-semibold text-xs">
                      {formatPriceNum(item.unitPrice)}
                    </span>

                    {/* TOTAL */}
                    <span className="w-20 text-right bg-[#e8f1fc] text-[#0a2540] border border-blue-200/60 text-xs font-bold py-1 px-2 rounded-md shadow-2xs leading-none">
                      {formatPriceNum(item.subtotal)}
                    </span>

                    {/* AÇÃO: Lixeira compacta em vermelho */}
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        if (aoConfirmarExclusaoItem) {
                          aoConfirmarExclusaoItem(indiceOriginal);
                        }
                      }}
                      className={`w-7 h-7 rounded-lg transition-colors shrink-0 cursor-pointer flex justify-center items-center ${isFocadoExclusao
                        ? 'text-red-700 bg-red-100 hover:bg-red-200 font-bold'
                        : 'text-red-500 hover:text-red-700 bg-red-50/50 hover:bg-red-100 border border-red-100/60'
                        }`}
                      title="Cancelar item (F8)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Badge Contextual no Modo F8 */}
                {isFocadoExclusao && (
                  <div className="mt-1 flex items-center justify-between bg-red-100 text-red-900 px-2 py-0.5 rounded text-[9px] font-bold">
                    <span>Item Selecionado para Cancelamento</span>
                    <span className="bg-red-600 text-white px-1.5 py-0.2 rounded uppercase tracking-wide">
                      Tecle Enter
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 4. RODAPÉ FIXO DA SACOLA:
          - Única faixa horizontal azul-marinho: ITENS: X | VOLUMES: Y | TOTAL: R$ Z
          - 100% fixo sem se deslocar durante a rolagem de itens. */}
      <div className="mt-auto p-3 bg-white border-t border-slate-200/80 shrink-0 select-none">
        {/* Faixa Única Horizontal Azul-Marinho de Resumo (Exata à Imagem 1) */}
        <div className="bg-[#0a448d] rounded-xl p-2.5 px-4 text-white flex items-center justify-between shadow-md">
          {/* ITENS */}
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-blue-200 shrink-0" />
            <span className="text-xs sm:text-sm font-bold uppercase tracking-wider text-blue-100">
              ITENS: <strong className="text-white font-black font-mono text-sm sm:text-base ml-1">{totais.distinctItems}</strong>
            </span>
          </div>

          <span className="text-white/40 text-sm font-light select-none">|</span>

          {/* VOLUMES */}
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-200 shrink-0" />
            <span className="text-xs sm:text-sm font-bold uppercase tracking-wider text-blue-100">
              VOLUMES: <strong className="text-white font-black font-mono text-sm sm:text-base ml-1">{totais.totalVolumes}</strong>
            </span>
          </div>

          <span className="text-white/40 text-sm font-light select-none">|</span>

          {/* TOTAL */}
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="text-xs sm:text-sm font-bold uppercase tracking-wider text-blue-100">
              TOTAL: <strong className="text-white font-black italic tracking-tight font-sans text-base sm:text-lg ml-1">{formatBRL(totais.totalLiquido)}</strong>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
