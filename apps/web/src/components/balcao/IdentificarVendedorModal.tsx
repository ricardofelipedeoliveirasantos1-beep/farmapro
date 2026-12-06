import React, { useState, useEffect, useRef } from 'react';
import {
  User,
  Plus,
  X,
  Check,
  Contact,
  Store,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { VendedoresService, ResultadoValidacaoVendedor } from '../../services/vendedoresService.js';
import { VendedorResponsavel } from '../../types/balcao.js';

export interface IdentificarVendedorModalProps {
  aberto: boolean;
  matriculaInicial?: string;
  operadorAutenticado?: {
    id: string;
    matricula?: string;
    nome: string;
    cargoNome?: string;
  } | null;
  acao?: 'SALVAR' | 'IMPRIMIR';
  salvando?: boolean;
  erroSalvamento?: string | null;
  aoConfirmar: (vendedor: VendedorResponsavel) => void;
  aoFechar: () => void;
}

export const IdentificarVendedorModal: React.FC<IdentificarVendedorModalProps> = ({
  aberto,
  matriculaInicial = '',
  operadorAutenticado = null,
  acao: _acao = 'SALVAR',
  salvando = false,
  erroSalvamento = null,
  aoConfirmar,
  aoFechar,
}) => {
  const [matricula, setMatricula] = useState<string>('');
  const [resultado, setResultado] = useState<ResultadoValidacaoVendedor | null>(null);

  const inputMatriculaRef = useRef<HTMLInputElement>(null);

  const consultarVendedorOuAutenticado = (matEntrada: string): ResultadoValidacaoVendedor => {
    const matNormalizada = (matEntrada || '').trim().toUpperCase();
    if (!matNormalizada) {
      return {
        valido: false,
        mensagemErro: 'Informe a matrícula do vendedor responsável.',
      };
    }

    const matOperador = (operadorAutenticado?.matricula || '').trim().toUpperCase();
    const coincideOperador =
      Boolean(operadorAutenticado && matOperador) &&
      (matNormalizada === matOperador ||
        (/^\d+$/.test(matNormalizada) &&
          /^\d+$/.test(matOperador) &&
          parseInt(matNormalizada, 10) === parseInt(matOperador, 10)));

    if (coincideOperador && operadorAutenticado) {
      return {
        valido: true,
        vendedor: {
          id: operadorAutenticado.id,
          matricula: matOperador,
          nome: operadorAutenticado.nome,
          cargoNome: operadorAutenticado.cargoNome || 'Atendente de Balcão',
        },
      };
    }

    return VendedoresService.consultarVendedor(matNormalizada);
  };

  // Inicializa estado e foca o campo de matrícula ao abrir
  useEffect(() => {
    if (aberto) {
      const inicialLimpa = (matriculaInicial || operadorAutenticado?.matricula || '')
        .trim()
        .toUpperCase();
      const matFinal = inicialLimpa || '01';
      setMatricula(matFinal);

      // Validação em tempo real imediata priorizando o operador autenticado na estação
      const res = consultarVendedorOuAutenticado(matFinal);
      setResultado(res);

      setTimeout(() => {
        if (inputMatriculaRef.current) {
          inputMatriculaRef.current.focus();
          inputMatriculaRef.current.select();
        }
      }, 50);
    }
  }, [aberto, matriculaInicial, operadorAutenticado]);

  if (!aberto) return null;

  const handleMatriculaChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const valorNormalizado = e.target.value.trim().toUpperCase();
    setMatricula(valorNormalizado);

    if (valorNormalizado) {
      const res = consultarVendedorOuAutenticado(valorNormalizado);
      setResultado(res);
    } else {
      setResultado(null);
    }
  };

  // Submissão do vendedor identificado
  const handleConfirmar = () => {
    if (salvando) return;

    const matLimpa = matricula.trim().toUpperCase();
    if (!matLimpa) {
      setResultado({
        valido: false,
        mensagemErro: 'Informe a matrícula do vendedor responsável (ex.: 01, 02).',
      });
      inputMatriculaRef.current?.focus();
      return;
    }

    const res = consultarVendedorOuAutenticado(matLimpa);
    setResultado(res);

    if (res.valido && res.vendedor) {
      aoConfirmar(res.vendedor);
    } else {
      inputMatriculaRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleConfirmar();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (!salvando) {
        aoFechar();
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-identificar-vendedor-titulo"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div className="relative w-full max-w-[470px] bg-[#f0f4f9] rounded-[26px] shadow-[0_20px_50px_rgba(0,18,60,0.4),0_0_0_1px_rgba(255,255,255,0.8)_inset] overflow-hidden border border-slate-200/60 text-slate-800">
        {/* 1. Cabeçalho Azul Royal Profundo com Iluminação Ciano e Logotipo FarmaPro */}
        <div className="relative overflow-hidden bg-gradient-to-r from-[#00174c] via-[#003893] to-[#001445] px-4 py-3.5 text-white select-none">
          {/* Efeito de iluminação ciano ambiente superior */}
          <div className="absolute -top-10 left-1/2 -translate-x-1/2 w-64 h-24 bg-cyan-400/25 rounded-full blur-2xl pointer-events-none" />

          <div className="relative z-10 flex items-center justify-between">
            {/* Bloco Esquerdo: Logo FarmaPro + Divisória + Badge Vendedor + Títulos */}
            <div className="flex items-center gap-2.5 sm:gap-3">
              {/* Logotipo FarmaPro Oficial */}
              <div className="flex items-center gap-1.5">
                <div className="w-7 h-7 rounded-lg bg-blue-600/40 border border-cyan-400/80 flex items-center justify-center shadow-[0_0_10px_rgba(34,211,238,0.5)] shrink-0">
                  <Plus className="w-4 h-4 text-cyan-300 stroke-[3]" />
                </div>
                <div className="flex flex-col">
                  <span className="text-[15px] font-black tracking-tight text-white leading-none">
                    FarmaPro
                  </span>
                  <span className="text-[7.5px] font-medium text-cyan-200/90 tracking-tight leading-tight mt-0.5">
                    Gestão Farmacêutica Inteligente
                  </span>
                </div>
              </div>

              {/* Separador Vertical */}
              <div className="h-6 w-[1px] bg-white/20 shrink-0" />

              {/* Ícone de Identificação Circular com Brilho Ciano */}
              <div className="w-8 h-8 rounded-full bg-blue-600 border border-cyan-300 flex items-center justify-center text-white shadow-[0_0_12px_rgba(34,211,238,0.7)] shrink-0">
                <User className="w-4 h-4 text-white stroke-[2.2]" />
              </div>

              {/* Título e Subtítulo */}
              <div className="flex flex-col">
                <h3
                  id="modal-identificar-vendedor-titulo"
                  className="text-[14px] sm:text-[15px] font-bold text-white leading-tight"
                >
                  Identificação do Vendedor
                </h3>
                <p className="text-[10px] sm:text-[11px] text-blue-100/80 leading-tight">
                  Informe sua matrícula para registrar a pré-venda
                </p>
              </div>
            </div>

            {/* Botão Circular Translúcido de Fechar */}
            <button
              type="button"
              onClick={aoFechar}
              disabled={salvando}
              className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white/90 hover:text-white transition-all cursor-pointer shadow-sm shrink-0 disabled:opacity-40"
              title="Cancelar (ESC)"
            >
              <X className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>

          {/* Curva decorativa e linha inferior elétrica ciano brilhante */}
          <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_10px_#22d3ee] pointer-events-none" />
        </div>

        {/* 2. Corpo do Modal */}
        <div className="px-6 pt-5 pb-5 space-y-4">
          {/* Seção: Matrícula do Vendedor */}
          <div className="flex flex-col items-center">
            {/* Título com Ícone de Crachá/Identificação */}
            <div className="flex items-center justify-center gap-2 mb-2 text-[#002266]">
              <Contact className="w-5 h-5 text-[#002266] stroke-[2.2]" />
              <span className="text-[16px] font-extrabold text-[#002266] tracking-tight">
                Matrícula do Vendedor
              </span>
            </div>

            {/* Campo Compacto Centralizado de Matrícula — Reprodução Fiel da Imagem de Referência */}
            <div className="flex items-center w-1/2 max-w-[180px] h-11 bg-white rounded-2xl border-2 border-blue-500 shadow-[0_0_16px_rgba(59,130,246,0.35)] overflow-hidden transition-all focus-within:ring-2 focus-within:ring-cyan-400">
              <input
                ref={inputMatriculaRef}
                type="text"
                inputMode="numeric"
                value={matricula}
                onChange={handleMatriculaChange}
                onKeyDown={handleKeyDown}
                disabled={salvando}
                placeholder=""
                maxLength={8}
                className="flex-1 h-full px-2 bg-white text-xl font-black text-slate-900 tracking-wider outline-none text-center"
                autoComplete="off"
                spellCheck={false}
              />
              <div className="w-11 h-full bg-[#e8f1fc] border-l border-blue-100 flex items-center justify-center text-blue-500 shrink-0 pointer-events-none">
                <User className="w-4 h-4 stroke-[2.2]" />
              </div>
            </div>
          </div>

          {/* Seção: Cartão Verde de Vendedor Identificado */}
          {resultado?.valido && resultado.vendedor ? (
            <div className="w-full rounded-2xl border-2 border-[#86efac] bg-gradient-to-b from-[#eefdf5] via-[#e1faeb] to-[#d3f7e1] p-3.5 shadow-[0_4px_16px_rgba(16,185,129,0.12)] animate-in fade-in zoom-in-95 duration-150">
              {/* Cabeçalho do Cartão Verde */}
              <div className="flex items-center gap-2 pb-2 mb-2 border-b border-emerald-200/90">
                <div className="w-4 h-4 rounded-full bg-emerald-600 flex items-center justify-center text-white shrink-0 shadow-xs">
                  <Check className="w-3 h-3 stroke-[3]" />
                </div>
                <span className="text-[12px] font-black tracking-wider text-emerald-800 uppercase">
                  VENDEDOR IDENTIFICADO
                </span>
              </div>

              {/* Corpo do Cartão Verde */}
              <div className="flex items-center gap-3.5">
                {/* Avatar Ilustrativo com Avental Verde */}
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-b from-[#bcf0d0] to-[#80e2a4] flex items-center justify-center shrink-0 shadow-inner overflow-hidden border border-emerald-300">
                  <svg viewBox="0 0 48 48" className="w-11 h-11" fill="none">
                    {/* Cabeça */}
                    <circle cx="24" cy="14" r="8" fill="#15803d" />
                    {/* Corpo */}
                    <path d="M12 40 C12 28 36 28 36 40 Z" fill="#15803d" />
                    {/* Avental Branco */}
                    <path d="M18 29 L30 29 L28 40 L20 40 Z" fill="#ffffff" />
                    {/* Alças do Avental */}
                    <path
                      d="M20 29 L21 24 M28 29 L27 24"
                      stroke="#ffffff"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                {/* Dados do Vendedor */}
                <div className="flex flex-col min-w-0">
                  <span className="text-[17px] font-black text-[#0f244a] leading-tight truncate">
                    {resultado.vendedor.nome}
                  </span>

                  {/* Badges de Matrícula e Cargo */}
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    {/* Badge Matrícula */}
                    <div className="bg-white/80 border border-emerald-300 rounded-lg px-2 py-0.5 flex items-center gap-1 text-[11px] text-slate-700 shadow-2xs font-medium">
                      <Contact className="w-3.5 h-3.5 text-emerald-700 stroke-[2.2]" />
                      <span>
                        Matrícula:{' '}
                        <strong className="text-emerald-800 font-extrabold">
                          {resultado.vendedor.matricula}
                        </strong>
                      </span>
                    </div>

                    {/* Divisor Vertical */}
                    <span className="text-emerald-300 font-light select-none">|</span>

                    {/* Badge Cargo */}
                    <div className="bg-emerald-100/90 border border-emerald-300 rounded-lg px-2 py-0.5 flex items-center gap-1.5 text-[11px] text-emerald-900 font-semibold shadow-2xs">
                      <Store className="w-3.5 h-3.5 text-emerald-700 stroke-[2.2]" />
                      <span>{resultado.vendedor.cargoNome}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : resultado && !resultado.valido ? (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-red-900 flex items-center gap-2.5 text-xs animate-in fade-in duration-150">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span className="font-medium">{resultado.mensagemErro}</span>
            </div>
          ) : null}

          {/* Banner de erro de salvamento da API, se houver */}
          {erroSalvamento && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 text-amber-900 flex items-start gap-2 text-xs">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span className="leading-tight">{erroSalvamento}</span>
            </div>
          )}

          {/* 3. Botões Inferiores com RIGOROSAMENTE a MESMA LARGURA e ALTURA */}
          <div className="grid grid-cols-2 gap-3.5 w-full pt-1">
            {/* Botão Esquerdo: Salvar Pré-venda (Verde Vibrante Glossy) */}
            <button
              type="button"
              onClick={handleConfirmar}
              disabled={salvando || !resultado?.valido}
              className={`h-[56px] w-full rounded-2xl font-bold flex flex-col items-center justify-center transition-all select-none shadow-[0_6px_20px_rgba(0,180,80,0.42)] ${
                salvando
                  ? 'bg-emerald-700 text-white cursor-wait'
                  : resultado?.valido
                  ? 'bg-gradient-to-b from-[#00b248] via-[#009b3e] to-[#007a34] text-white hover:brightness-105 active:scale-[0.98] border border-emerald-300/60 cursor-pointer'
                  : 'bg-emerald-800/40 text-white/50 cursor-not-allowed border border-emerald-700/30'
              }`}
            >
              {salvando ? (
                <div className="flex items-center gap-2 text-[14px] font-extrabold text-white">
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Salvando no banco...</span>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 text-[15px] font-extrabold text-white tracking-tight">
                    <Check className="w-5 h-5 stroke-[3]" />
                    <span>Salvar Pré-venda</span>
                  </div>
                  <span className="px-2.5 py-[1.5px] bg-[#004e21]/80 text-[10px] font-black rounded-md text-emerald-100 uppercase tracking-wider leading-none mt-0.5 shadow-2xs border border-emerald-400/30">
                    Enter
                  </span>
                </>
              )}
            </button>

            {/* Botão Direito: Cancelar (Branco Gelo Glossy com Ícone X) */}
            <button
              type="button"
              onClick={aoFechar}
              disabled={salvando}
              className="h-[56px] w-full rounded-2xl font-bold flex flex-col items-center justify-center transition-all select-none shadow-[0_4px_16px_rgba(0,0,0,0.08)] bg-gradient-to-b from-white via-[#f8fafc] to-[#e2e8f0] text-slate-800 hover:bg-slate-100 active:scale-[0.98] border border-slate-300 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="flex items-center gap-1.5 text-[15px] font-extrabold text-[#0f244a] tracking-tight">
                <X className="w-5 h-5 stroke-[2.5] text-slate-800" />
                <span>Cancelar</span>
              </div>
              <span className="px-2.5 py-[1.5px] bg-slate-200/90 text-[10px] font-black rounded-md text-slate-700 uppercase tracking-wider leading-none mt-0.5 border border-slate-300 shadow-2xs">
                ESC
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
