import crypto from 'node:crypto';

/**
 * Regras de negócio da Pré-Venda FarmaPro (numeração aleatória, validade e bloqueio).
 *
 * Este módulo é intencionalmente puro (sem banco de dados) para que as regras
 * possam ser testadas de forma isolada e reutilizadas por qualquer camada.
 */

/** Validade oficial da pré-venda: 24 horas contadas do horário do servidor. */
export const VALIDADE_PRE_VENDA_HORAS = 24;
export const VALIDADE_PRE_VENDA_MINUTOS = VALIDADE_PRE_VENDA_HORAS * 60; // 1440

/** Tamanho fixo do número público (sempre 5 dígitos, com zeros à esquerda). */
export const TAMANHO_NUMERO_PUBLICO = 5;

/** Tentativas de geração antes de desistir (colisões). */
export const MAX_TENTATIVAS_NUMERO_PUBLICO = 30;

/** Faixa do número público: 00000 a 99999. */
export const MINIMO_NUMERO_PUBLICO = 0;
export const MAXIMO_NUMERO_PUBLICO = 100000;

/** Situações operacionais da pré-venda (vocabulário de negócio). */
export type SituacaoPreVenda =
  | 'DISPONIVEL'
  | 'RESERVADA'
  | 'RECUPERADA'
  | 'FINALIZADA'
  | 'CANCELADA'
  | 'EXPIRADA';

/**
 * Mapeia o status persistido no banco para a situação de negócio.
 *
 * Persistido (histórico existente, preservado): PENDENTE, EM_ATENDIMENTO,
 * FINALIZADA, CANCELADA, EXPIRADA.
 *
 * DISPONIVEL    <- PENDENTE
 * RESERVADA     <- EM_ATENDIMENTO (com reserva ativa de outra sessão)
 * RECUPERADA    <- EM_ATENDIMENTO (carregada na sacola da sessão atual)
 * FINALIZADA    <- FINALIZADA
 * CANCELADA     <- CANCELADA
 * EXPIRADA      <- EXPIRADA
 */
export function mapearSituacao(
  status: string,
  expirada: boolean,
  reservadaPorOutraSessao = false,
): SituacaoPreVenda {
  switch (status) {
    case 'FINALIZADA':
      return 'FINALIZADA';
    case 'CANCELADA':
      return 'CANCELADA';
    case 'EXPIRADA':
      return 'EXPIRADA';
    case 'EM_ATENDIMENTO':
      if (expirada) return 'EXPIRADA';
      return reservadaPorOutraSessao ? 'RESERVADA' : 'RECUPERADA';
    default:
      return expirada ? 'EXPIRADA' : 'DISPONIVEL';
  }
}

/** Mensagens oficiais exibidas ao balconista/operador. */
export const MENSAGENS_BLOQUEIO = {
  UTILIZADA:
    'PRÉ-VENDA JÁ UTILIZADA\n\nEsta pré-venda já foi utilizada em uma compra paga e não pode ser recuperada novamente.',
  EXPIRADA:
    'PRÉ-VENDA EXPIRADA\n\nA validade de 24 horas foi ultrapassada. Esta pré-venda não pode mais ser recuperada.',
  CANCELADA: 'PRÉ-VENDA CANCELADA\n\nEsta pré-venda foi cancelada e não pode ser recuperada.',
  RESERVADA:
    'PRÉ-VENDA RESERVADA\n\nEsta pré-venda está em utilização em outra sessão do Painel de Venda.',
  NAO_ENCONTRADA: 'PRÉ-VENDA NÃO ENCONTRADA\n\nVerifique o número de 5 dígitos informado.',
} as const;

export interface ResultadoAvaliacao {
  /** true quando a pré-venda pode ser carregada na sacola. */
  permitido: boolean;
  situacao: SituacaoPreVenda;
  /** Código estável para tratamento programático. */
  codigo:
    | 'OK'
    | 'UTILIZADA'
    | 'EXPIRADA'
    | 'CANCELADA'
    | 'RESERVADA'
    | 'NAO_ENCONTRADA';
  /** Mensagem pronta para exibição (apenas quando bloqueado). */
  motivo?: string;
}

/**
 * Formata um número inteiro no público de 5 dígitos preservando zeros à esquerda.
 * O número público é sempre armazenado como TEXTO.
 */
export function formatarNumeroPublico(numero: number): string {
  if (!Number.isInteger(numero) || numero < MINIMO_NUMERO_PUBLICO || numero >= MAXIMO_NUMERO_PUBLICO) {
    throw new Error('Número público da pré-venda fora da faixa válida (00000 a 99999).');
  }
  return String(numero).padStart(TAMANHO_NUMERO_PUBLICO, '0');
}

/**
 * Gera um número público aleatório de 5 dígitos usando gerador criptograficamente
 * seguro (crypto.randomInt). Nunca usa contador sequencial nem timestamp.
 */
export function gerarNumeroPublicoAleatorio(): string {
  const numero = crypto.randomInt(MINIMO_NUMERO_PUBLICO, MAXIMO_NUMERO_PUBLICO);
  return formatarNumeroPublico(numero);
}

/** Normaliza qualquer entrada (leitura de código de barras ou digitação) para 5 dígitos. */
export function normalizarNumeroPublico(valor: string): string {
  const apenasDigitos = String(valor ?? '').replace(/\D+/g, '');
  return apenasDigitos.slice(-TAMANHO_NUMERO_PUBLICO).padStart(TAMANHO_NUMERO_PUBLICO, '0');
}

/** Calcula o instante de expiração a partir da criação. */
export function calcularExpiracaoEm(
  criadoEm: Date | string,
  validadeMinutos: number = VALIDADE_PRE_VENDA_MINUTOS,
): Date {
  const inicio = criadoEm instanceof Date ? new Date(criadoEm.getTime()) : new Date(criadoEm);
  if (Number.isNaN(inicio.getTime())) {
    throw new Error('Data de criação inválida para calcular a validade da pré-venda.');
  }
  return new Date(inicio.getTime() + validadeMinutos * 60_000);
}

/** Informa se a pré-venda passou do prazo de validade. */
export function estaExpirada(
  criadoEm: Date | string,
  validadeMinutos: number = VALIDADE_PRE_VENDA_MINUTOS,
  agora: Date = new Date(),
): boolean {
  return agora.getTime() >= calcularExpiracaoEm(criadoEm, validadeMinutos).getTime();
}

/**
 * Regra central de recuperação da pré-venda no Painel de Venda.
 * A aleatoriedade NUNCA substitui a validação de unicidade nem o bloqueio
 * de pré-vendas utilizadas, canceladas, expiradas ou reservadas.
 */
export function avaliarRecuperacao(params: {
  status: string;
  criadoEm: Date | string;
  validadeMinutos?: number;
  agora?: Date;
  sessaoAtual?: string;
  reservaSessao?: string | null;
}): ResultadoAvaliacao {
  const {
    status,
    criadoEm,
    validadeMinutos = VALIDADE_PRE_VENDA_MINUTOS,
    agora = new Date(),
    sessaoAtual,
    reservaSessao = null,
  } = params;

  const expirada = estaExpirada(criadoEm, validadeMinutos, agora);
  const reservadaPorOutraSessao =
    status === 'EM_ATENDIMENTO' &&
    Boolean(reservaSessao) &&
    Boolean(sessaoAtual) &&
    reservaSessao !== sessaoAtual;

  const situacao = mapearSituacao(status, expirada, reservadaPorOutraSessao);

  switch (situacao) {
    case 'FINALIZADA':
      return {
        permitido: false,
        situacao,
        codigo: 'UTILIZADA',
        motivo: MENSAGENS_BLOQUEIO.UTILIZADA,
      };
    case 'CANCELADA':
      return {
        permitido: false,
        situacao,
        codigo: 'CANCELADA',
        motivo: MENSAGENS_BLOQUEIO.CANCELADA,
      };
    case 'EXPIRADA':
      return {
        permitido: false,
        situacao,
        codigo: 'EXPIRADA',
        motivo: MENSAGENS_BLOQUEIO.EXPIRADA,
      };
    case 'RESERVADA':
      return {
        permitido: false,
        situacao,
        codigo: 'RESERVADA',
        motivo: MENSAGENS_BLOQUEIO.RESERVADA,
      };
    default:
      return { permitido: true, situacao, codigo: 'OK' };
  }
}
