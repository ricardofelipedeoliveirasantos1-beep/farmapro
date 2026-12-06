import React, { useState, useEffect } from 'react';
import {
  Calendar,
  Clock,
  Store,
  User,
  ChevronDown,
  ClipboardList,
  Maximize2,
  Minimize2,
  HelpCircle,
  Lock,
} from 'lucide-react';
import { OpcaoMenuPainelVenda } from './PainelVendaMenu.js';
import { alternarTelaCheiaExclusivaF11 } from '../../utils/telaCheia.js';
import { OperadorEstacao, useAuth } from '../../contexts/AuthContext.js';

interface PainelVendaHeaderProps {
  operadorEstacao?: OperadorEstacao | null;
  operadorNome?: string;
  filialNome: string;
  contadorPreVendas: number;
  abaAtiva: string;
  aoSelecionarOpcaoMenu: (opcao: OpcaoMenuPainelVenda) => void;
  aoAbrirAtalhos?: () => void;
  aoTrocarUsuario?: () => void;
  aoBloquearEstacao?: () => void;
  aoSair?: () => void;
}

export const PainelVendaHeader: React.FC<PainelVendaHeaderProps> = ({
  operadorEstacao: operadorEstacaoProp,
  operadorNome: _operadorNome,
  filialNome,
  contadorPreVendas: _contadorPreVendas,
  abaAtiva: _abaAtiva,
  aoSelecionarOpcaoMenu: _aoSelecionarOpcaoMenu,
  aoAbrirAtalhos,
  aoTrocarUsuario,
  aoBloquearEstacao,
  aoSair: _aoSair,
}) => {
  let operadorEstacaoContexto: OperadorEstacao | null = null;
  try {
    operadorEstacaoContexto = useAuth().operadorEstacao;
  } catch {
    operadorEstacaoContexto = null;
  }
  const operadorEstacao =
    operadorEstacaoProp !== undefined ? operadorEstacaoProp : operadorEstacaoContexto;

  const [dataAtual, setDataAtual] = useState<string>('');
  const [horaAtual, setHoraAtual] = useState<string>('');
  const [menuUsuarioAberto, setMenuUsuarioAberto] = useState<boolean>(false);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);

  // Atualização em tempo real do relógio
  useEffect(() => {
    const atualizarDataHora = () => {
      const agora = new Date();
      setDataAtual(
        agora.toLocaleDateString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        }),
      );
      setHoraAtual(
        agora.toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
    };

    atualizarDataHora();
    const interval = setInterval(atualizarDataHora, 1000);
    return () => clearInterval(interval);
  }, []);

  // Monitora alterações de tela cheia disparadas externamente ou por teclas nativas
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullScreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Alternância de Tela Cheia exclusiva via helper unificado F11
  const toggleFullScreen = () => {
    void alternarTelaCheiaExclusivaF11();
  };

  const nomeOperadorExibido = operadorEstacao?.nome?.trim() || 'Operador não identificado';
  const matriculaOperadorExibida = operadorEstacao?.matricula?.trim() || '';
  const funcaoOperadorExibida =
    operadorEstacao?.cargo?.trim() ||
    operadorEstacao?.cargoNome?.trim() ||
    operadorEstacao?.nivelAcesso ||
    '';
  const filialExibida = operadorEstacao?.filialNome
    ? operadorEstacao.filialCodigo
      ? `${operadorEstacao.filialNome} (${operadorEstacao.filialCodigo})`
      : operadorEstacao.filialNome
    : filialNome || 'Filial não identificada';

  return (
    <header className="relative z-40 h-14 shrink-0 bg-gradient-to-r from-[#0a1e38] via-[#0f2d59] to-[#0a1e38] text-white px-3 py-2 flex items-center justify-between gap-2 flex-nowrap border-b border-blue-900/80 shadow-md select-none font-sans">
      {/* LADO ESQUERDO: LOGO + PAINEL DE VENDA + FILIAL */}
      <div className="flex items-center gap-2 shrink-0 flex-nowrap">
        <div className="h-10 flex items-center gap-2 px-2 rounded-lg shrink-0">
          <img
            src="/logo-farmapro-emblema.png"
            alt="FarmaPro Emblema"
            className="w-7 h-7 object-contain drop-shadow-xs"
          />
          <span className="text-sm sm:text-base font-black tracking-tight text-white whitespace-nowrap">
            FarmaPro
          </span>
        </div>

        <div className="h-10 px-3 rounded-lg bg-blue-950/60 border border-blue-500/30 flex items-center gap-1.5 text-xs font-bold text-blue-100 whitespace-nowrap shrink-0">
          <ClipboardList className="w-4 h-4 text-blue-300 shrink-0" />
          <span>Painel de Venda</span>
        </div>

        <div className="hidden md:flex h-10 px-3 rounded-lg bg-blue-950/60 border border-blue-500/30 items-center gap-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0">
          <Store className="w-3.5 h-3.5 text-blue-300 shrink-0" />
          <span>{filialExibida}</span>
        </div>
      </div>

      {/* LADO DIREITO: OPERADOR + DATA/HORA + AÇÕES */}
      <div className="flex items-center gap-2 shrink-0 flex-nowrap">
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuUsuarioAberto(!menuUsuarioAberto)}
            className="h-10 px-3 rounded-lg bg-blue-950/60 hover:bg-blue-800/50 border border-blue-500/30 flex items-center gap-1.5 text-xs font-semibold text-white whitespace-nowrap transition-colors cursor-pointer"
            title="Opções do Operador"
          >
            <User className="w-3.5 h-3.5 text-blue-300 shrink-0" />
            <span className="max-w-[170px] truncate">{nomeOperadorExibido}</span>
            {matriculaOperadorExibida && (
              <span className="hidden sm:inline text-[10px] font-mono text-blue-200 bg-blue-900/70 px-1.5 py-0.5 rounded">
                {matriculaOperadorExibida}
              </span>
            )}
            <ChevronDown className="w-3.5 h-3.5 text-blue-300 shrink-0" />
          </button>

          {menuUsuarioAberto && (
            <div className="absolute right-0 mt-1.5 w-56 bg-[#091f3c] border border-blue-800/80 rounded-xl shadow-xl py-1.5 text-xs text-slate-200 z-50">
              <div className="px-3 py-2 border-b border-blue-800/40 space-y-0.5">
                <p className="font-bold text-white truncate">{nomeOperadorExibido}</p>
                {(matriculaOperadorExibida || funcaoOperadorExibida) && (
                  <p className="text-[10px] text-blue-200 truncate">
                    {matriculaOperadorExibida ? `Matrícula: ${matriculaOperadorExibida}` : ''}
                    {matriculaOperadorExibida && funcaoOperadorExibida ? ' • ' : ''}
                    {funcaoOperadorExibida}
                  </p>
                )}
                <p className="text-[10px] text-blue-300 truncate">{filialExibida}</p>
              </div>
              {(aoTrocarUsuario || aoBloquearEstacao) && (
                <>
                  {aoTrocarUsuario && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuUsuarioAberto(false);
                        aoTrocarUsuario();
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-blue-800/40 text-blue-100 flex items-center gap-2 cursor-pointer"
                    >
                      <User className="w-3.5 h-3.5" />
                      <span>Trocar Operador</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuUsuarioAberto(false);
                      (aoBloquearEstacao || aoTrocarUsuario)?.();
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-red-900/40 text-amber-200 flex items-center gap-2 cursor-pointer border-t border-blue-800/40"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Bloquear Estação</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="hidden lg:flex h-10 px-3 rounded-lg bg-blue-950/60 border border-blue-500/30 items-center gap-2 text-xs text-blue-100 font-mono whitespace-nowrap shrink-0">
          <Calendar className="w-3.5 h-3.5 text-blue-300 shrink-0" />
          <span>{dataAtual || '--/--/----'}</span>
          <span className="text-blue-400/50 font-sans">•</span>
          <Clock className="w-3.5 h-3.5 text-blue-300 shrink-0" />
          <span>{horaAtual || '--:--:--'}</span>
        </div>

        <button
          type="button"
          onClick={toggleFullScreen}
          className="h-10 w-10 rounded-lg bg-blue-950/60 hover:bg-blue-800/50 border border-blue-500/30 text-blue-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          title={isFullScreen ? 'Sair da Tela Cheia' : 'Modo Tela Cheia'}
          aria-label="Alternar Tela Cheia"
        >
          {isFullScreen ? (
            <Minimize2 className="w-4 h-4 text-blue-300" />
          ) : (
            <Maximize2 className="w-4 h-4 text-blue-300" />
          )}
        </button>

        {aoAbrirAtalhos && (
          <button
            type="button"
            onClick={aoAbrirAtalhos}
            className="h-10 w-10 rounded-lg bg-blue-950/60 hover:bg-blue-800/50 border border-blue-500/30 text-blue-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Atalhos do Teclado e Ajuda (F11)"
            aria-label="Atalhos do Teclado (F11)"
          >
            <HelpCircle className="w-4 h-4 text-blue-300" />
          </button>
        )}
      </div>
    </header>
  );
};
