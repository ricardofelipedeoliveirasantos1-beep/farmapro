import React from 'react';

interface BalcaoFooterShortcutsProps {
  isEdicaoAtiva?: boolean;
}

interface AtalhoRodape {
  tecla: string;
  rotulo: string;
  cor: string;
}

export const BalcaoFooterShortcuts: React.FC<BalcaoFooterShortcutsProps> = ({
  isEdicaoAtiva = false,
}) => {
  const atalhos: AtalhoRodape[] = [
    {
      tecla: 'F1',
      rotulo: 'Pesquisar Produto',
      cor: 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400/70',
    },
    {
      tecla: 'F2',
      rotulo: isEdicaoAtiva ? 'Atualizar Pré-Venda' : 'Salvar Pré-Venda',
      cor: 'bg-blue-600 hover:bg-blue-500 border-blue-400/70',
    },
    {
      tecla: 'F3',
      rotulo: 'Imprimir Comanda',
      cor: 'bg-violet-600 hover:bg-violet-500 border-violet-400/70',
    },
    {
      tecla: 'F8',
      rotulo: 'Cancelar Item',
      cor: 'bg-red-600 hover:bg-red-500 border-red-400/70',
    },
    {
      tecla: 'F10',
      rotulo: 'Identificar Cliente',
      cor: 'bg-orange-500 hover:bg-orange-400 border-orange-300/70',
    },
    {
      tecla: 'Ctrl+D',
      rotulo: 'Desconto',
      cor: 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400/70',
    },
    {
      tecla: 'F11',
      rotulo: 'Tela Cheia',
      cor: 'bg-sky-500 hover:bg-sky-400 border-sky-300/70',
    },
    {
      tecla: 'ESC',
      rotulo: 'Voltar à Pesquisa',
      cor: 'bg-blue-900 hover:bg-blue-800 border-blue-700/80',
    },
  ];

  return (
    <footer className="w-full h-14 shrink-0 bg-gradient-to-r from-[#0a1e38] via-[#0f2d59] to-[#0a1e38] border-t border-blue-900/80 text-white px-3 py-2 shadow-md select-none font-sans z-30 flex items-center">
      <div className="w-full grid grid-cols-8 gap-1.5 sm:gap-2">
        {atalhos.map((item) => (
          <div
            key={item.tecla}
            title={`${item.tecla} — ${item.rotulo}`}
            className={`h-10 px-1.5 rounded-lg border flex items-center justify-center gap-1.5 shadow-xs min-w-0 transition-colors ${item.cor}`}
          >
            <kbd className="bg-white/25 border-white/40 text-white font-mono font-bold text-[11px] px-1.5 py-0.5 rounded shrink-0">
              {item.tecla}
            </kbd>
            <span className="text-[11px] font-semibold text-white tracking-tight whitespace-nowrap truncate">
              {item.rotulo}
            </span>
          </div>
        ))}
      </div>
    </footer>
  );
};
