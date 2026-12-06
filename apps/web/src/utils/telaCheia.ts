/**
 * Utilitário centralizado para controle exclusivo da Tela Cheia pela tecla F11
 * com proteção via Keyboard Lock API contra saída acidental pelo ESC no Chrome/Edge.
 */

interface NavigatorComKeyboardLock {
  keyboard?: {
    lock?: (keyCodes?: string[]) => Promise<void>;
    unlock?: () => void;
  };
}

export async function ativarBloqueioEscEmTelaCheia(): Promise<void> {
  if (typeof navigator === 'undefined' || typeof document === 'undefined') return;
  if (!document.fullscreenElement) return;
  const nav = navigator as Navigator & NavigatorComKeyboardLock;
  if (nav.keyboard && typeof nav.keyboard.lock === 'function') {
    try {
      await nav.keyboard.lock(['Escape']);
    } catch {
      // Silencioso caso o ambiente/navegador não suporte Keyboard Lock API
    }
  }
}

export function liberarBloqueioEscTelaCheia(): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & NavigatorComKeyboardLock;
  if (nav.keyboard && typeof nav.keyboard.unlock === 'function') {
    try {
      nav.keyboard.unlock();
    } catch {
      // Ignora falhas de unlock quando não estava bloqueado
    }
  }
}

export async function alternarTelaCheiaExclusivaF11(): Promise<boolean> {
  if (typeof document === 'undefined') return false;

  if (!document.fullscreenElement) {
    if (typeof document.documentElement?.requestFullscreen === 'function') {
      try {
        await document.documentElement.requestFullscreen();
        await ativarBloqueioEscEmTelaCheia();
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  liberarBloqueioEscTelaCheia();
  if (typeof document.exitFullscreen === 'function') {
    try {
      await document.exitFullscreen();
    } catch {
      // Ignora erros transitórios de saída de fullscreen
    }
  }
  return false;
}
