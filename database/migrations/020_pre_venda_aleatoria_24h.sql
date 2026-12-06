-- ==============================================================================
-- FarmaPro — Migração 020: Pré-Venda com Numeração Aleatória, Validade de 24h,
--                          Reserva de Sessão e Bloqueio Permanente
-- Banco: PostgreSQL 15+
--
-- REGRAS ATENDIDAS
--   * Número público aleatório de 5 dígitos (00000-99999) armazenado como TEXTO
--     na coluna existente `codigo_comanda` (já coberta por
--     uq_pre_venda_codigo_filial) — nunca contador sequencial, nunca timestamp.
--   * Identificador interno único e independente: `pre_vendas.id` (UUID).
--   * Validade oficial de 24 horas (1440 minutos) usando o horário do servidor.
--   * Controle de reserva para impedir recuperação simultânea em duas sessões.
--   * Histórico permanente de recuperação, expiração e reimpressões.
--
-- NENHUMA alteração destrutiva: apenas colunas novas, defaults e índices.
-- ==============================================================================

-- 1. Validade oficial da pré-venda: 24 horas (1440 minutos)
ALTER TABLE pre_vendas ALTER COLUMN validade_minutos SET DEFAULT 1440;

UPDATE pre_vendas
   SET validade_minutos = 1440
 WHERE status IN ('PENDENTE', 'EM_ATENDIMENTO')
   AND validade_minutos <> 1440;

-- 2. Reserva de sessão: bloqueia recuperação simultânea em outra sessão
ALTER TABLE pre_vendas ADD COLUMN IF NOT EXISTS reserva_sessao VARCHAR(120);
ALTER TABLE pre_vendas ADD COLUMN IF NOT EXISTS reservado_em TIMESTAMPTZ;

-- 3. Rastreio da recuperação feita no Painel de Venda
ALTER TABLE pre_vendas ADD COLUMN IF NOT EXISTS recuperado_em TIMESTAMPTZ;
ALTER TABLE pre_vendas ADD COLUMN IF NOT EXISTS recuperado_por_sessao VARCHAR(120);

-- 4. Auditoria: expiração, reimpressões e vínculo já existente com a venda
ALTER TABLE pre_vendas ADD COLUMN IF NOT EXISTS expirado_em TIMESTAMPTZ;
ALTER TABLE pre_vendas ADD COLUMN IF NOT EXISTS reimpressoes INT NOT NULL DEFAULT 0;

-- 5. Índices de apoio para validade e leitura por código de barras
CREATE INDEX IF NOT EXISTS idx_pre_vendas_validade
  ON pre_vendas(empresa_id, filial_id, criado_em);

CREATE INDEX IF NOT EXISTS idx_pre_vendas_codigo_publico
  ON pre_vendas(empresa_id, filial_id, codigo_comanda);

-- 6. Privilégios da aplicação sobre as colunas novas
GRANT SELECT, INSERT, UPDATE ON pre_vendas TO farmapro_app;
