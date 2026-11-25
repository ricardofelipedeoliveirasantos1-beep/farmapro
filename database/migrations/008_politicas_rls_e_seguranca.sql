-- ==============================================================================
-- FarmaPro — Migração 008: Políticas de Row-Level Security (RLS) e Papéis de Banco
-- Banco: PostgreSQL 15+
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Criação de Roles Dedicadas do PostgreSQL (Compatível com Cloud e Supabase)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- Papel operacional de menor privilégio para execução da aplicação
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'farmapro_app') THEN
    CREATE ROLE farmapro_app NOINHERIT NOLOGIN;
  END IF;

  -- Papel de migrações e manutenção DDL
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'farmapro_migrator') THEN
    CREATE ROLE farmapro_migrator NOINHERIT NOLOGIN;
  END IF;

  -- Concede o papel farmapro_app ao usuário da conexão (ex: postgres) para permitir SET LOCAL ROLE farmapro_app
  BEGIN
    GRANT farmapro_app TO CURRENT_USER;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE NOTICE 'Aviso na associação de farmapro_app com CURRENT_USER: %', SQLERRM;
  END;
END $$;

-- ------------------------------------------------------------------------------
-- 1.1 Funções de Autorização Multi-Filial e Contexto Corporativo
-- ------------------------------------------------------------------------------

-- Verifica se o usuário autenticado possui perfil corporativo (PROPRIETARIO, ADMINISTRADOR ou GERENTE com permissão de filial)
CREATE OR REPLACE FUNCTION usuario_possui_acesso_corporativo()
RETURNS BOOLEAN AS $$
DECLARE
  v_empresa_id UUID;
  v_usuario_id UUID;
  v_possui BOOLEAN;
BEGIN
  v_empresa_id := current_empresa_id();
  v_usuario_id := current_usuario_id();

  IF v_empresa_id IS NULL OR v_usuario_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT EXISTS (
    SELECT 1 
    FROM usuarios_empresas ue
    WHERE ue.empresa_id = v_empresa_id
      AND ue.usuario_id = v_usuario_id
      AND ue.status = 'ATIVO'
      AND (
        ue.papel_empresa IN ('PROPRIETARIO', 'ADMINISTRADOR')
        OR EXISTS (
          SELECT 1
          FROM usuarios_filiais uf
          JOIN cargos c ON c.id = uf.cargo_id
          WHERE uf.empresa_id = v_empresa_id
            AND uf.usuario_id = v_usuario_id
            AND uf.status = 'ATIVO'
            AND c.status = 'ATIVO'
            AND (
              -- Nível executivo corporativo: exige AMBOS papel de gestão (ADMIN/GERENTE) E hierarquia executiva (1 ou 2)
              (c.nivel_acesso IN ('ADMIN', 'GERENTE') AND c.nivel_hierarquico <= 2)
              -- Permissão corporativa explícita atribuída ao cargo na empresa
              OR EXISTS (
                SELECT 1 FROM cargos_permissoes cp
                WHERE cp.cargo_id = c.id
                  AND cp.permissao_id IN ('filiais:gerenciar', 'configuracoes:gerenciar')
              )
            )
        )
      )
  ) INTO v_possui;

  RETURN COALESCE(v_possui, FALSE);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public;

-- Verifica se o usuário possui acesso a uma filial específica (seja corporativo ou vínculo direto)
CREATE OR REPLACE FUNCTION usuario_tem_acesso_filial(p_filial_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
  v_empresa_id UUID;
  v_usuario_id UUID;
BEGIN
  v_empresa_id := current_empresa_id();
  v_usuario_id := current_usuario_id();

  IF v_empresa_id IS NULL OR v_usuario_id IS NULL OR p_filial_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Se o usuário possui acesso corporativo, tem acesso a todas as filiais da empresa
  IF usuario_possui_acesso_corporativo() THEN
    RETURN TRUE;
  END IF;

  -- Caso contrário, verifica se o usuário possui vínculo ativo nesta filial específica
  RETURN EXISTS (
    SELECT 1 FROM usuarios_filiais uf
    WHERE uf.empresa_id = v_empresa_id
      AND uf.usuario_id = v_usuario_id
      AND uf.filial_id = p_filial_id
      AND uf.status = 'ATIVO'
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public;

-- Validação atômica e estrita de filial para políticas RLS (USING e WITH CHECK)
CREATE OR REPLACE FUNCTION filial_autorizada(p_filial_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
  v_filial_contexto UUID;
BEGIN
  v_filial_contexto := current_filial_id();

  -- Se o registro não possui filial (nível corporativo da empresa)
  IF p_filial_id IS NULL THEN
    RETURN usuario_possui_acesso_corporativo();
  END IF;

  -- Se há contexto de filial definido:
  -- o registro deve bater com o contexto e o usuário deve possuir acesso à filial
  IF v_filial_contexto IS NOT NULL THEN
    RETURN p_filial_id = v_filial_contexto AND usuario_tem_acesso_filial(p_filial_id);
  END IF;

  -- Se o contexto de filial é NULL:
  -- o acesso multi-filial SÓ É CONCEDIDO se comprovado acesso corporativo!
  IF usuario_possui_acesso_corporativo() THEN
    RETURN TRUE;
  END IF;

  -- Usuário comum com filial NULL: NEGAÇÃO TOTAL (nunca ganha acesso ampliado)
  RETURN FALSE;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public;

REVOKE ALL ON FUNCTION usuario_possui_acesso_corporativo() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION usuario_possui_acesso_corporativo() TO CURRENT_USER;
GRANT EXECUTE ON FUNCTION usuario_possui_acesso_corporativo() TO farmapro_app;

REVOKE ALL ON FUNCTION usuario_tem_acesso_filial(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION usuario_tem_acesso_filial(UUID) TO CURRENT_USER;
GRANT EXECUTE ON FUNCTION usuario_tem_acesso_filial(UUID) TO farmapro_app;

REVOKE ALL ON FUNCTION filial_autorizada(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION filial_autorizada(UUID) TO CURRENT_USER;
GRANT EXECUTE ON FUNCTION filial_autorizada(UUID) TO farmapro_app;

-- Verifica se o usuário possui determinada permissão dentro do escopo estrito de uma filial específica
CREATE OR REPLACE FUNCTION usuario_possui_permissao_local(p_filial_id UUID, p_permissao_id VARCHAR(60))
RETURNS BOOLEAN AS $$
DECLARE
  v_empresa_id UUID;
  v_usuario_id UUID;
  v_uf_id UUID;
  v_cargo_id UUID;
  v_concedida BOOLEAN;
  v_tem_cargo BOOLEAN;
BEGIN
  v_empresa_id := current_empresa_id();
  v_usuario_id := current_usuario_id();

  IF v_empresa_id IS NULL OR v_usuario_id IS NULL OR p_filial_id IS NULL OR p_permissao_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Proprietário e Administrador corporativo possuem todas as permissões em qualquer filial
  IF usuario_possui_acesso_corporativo() THEN
    RETURN TRUE;
  END IF;

  -- Localiza o vínculo ativo do colaborador na filial informada
  SELECT uf.id, uf.cargo_id INTO v_uf_id, v_cargo_id
  FROM usuarios_filiais uf
  WHERE uf.empresa_id = v_empresa_id
    AND uf.usuario_id = v_usuario_id
    AND uf.filial_id = p_filial_id
    AND uf.status = 'ATIVO';

  -- Se não possui vínculo ativo nesta filial, não possui permissão neste escopo local
  IF v_uf_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- 1. Verifica exceção explícita na filial (concessão ou revogação local)
  SELECT ufp.concedida INTO v_concedida
  FROM usuarios_filiais_permissoes ufp
  WHERE ufp.usuario_filial_id = v_uf_id
    AND ufp.permissao_id = p_permissao_id;

  IF v_concedida IS NOT NULL THEN
    RETURN v_concedida; -- TRUE: concedida localmente; FALSE: revogada localmente
  END IF;

  -- 2. Caso não haja exceção na filial, herda permissão padrão do cargo
  SELECT EXISTS (
    SELECT 1 FROM cargos_permissoes cp
    JOIN cargos c ON c.id = cp.cargo_id
    WHERE cp.cargo_id = v_cargo_id
      AND c.status = 'ATIVO'
      AND cp.permissao_id = p_permissao_id
  ) INTO v_tem_cargo;

  RETURN COALESCE(v_tem_cargo, FALSE);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public;

REVOKE ALL ON FUNCTION usuario_possui_permissao_local(UUID, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION usuario_possui_permissao_local(UUID, VARCHAR) TO CURRENT_USER;
GRANT EXECUTE ON FUNCTION usuario_possui_permissao_local(UUID, VARCHAR) TO farmapro_app;

-- ------------------------------------------------------------------------------
-- 2. Habilitação e Imposição de RLS em Todas as Tabelas Multiempresa
-- ------------------------------------------------------------------------------

-- Filiais
ALTER TABLE filiais ENABLE ROW LEVEL SECURITY;
ALTER TABLE filiais FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_filiais_isolamento ON filiais;
CREATE POLICY p_filiais_isolamento ON filiais
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id() AND usuario_possui_acesso_corporativo());

-- Usuários Empresas
ALTER TABLE usuarios_empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuarios_empresas FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_usuarios_empresas_isolamento ON usuarios_empresas;
CREATE POLICY p_usuarios_empresas_isolamento ON usuarios_empresas
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id() AND usuario_possui_acesso_corporativo());

-- Cargos
ALTER TABLE cargos ENABLE ROW LEVEL SECURITY;
ALTER TABLE cargos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_cargos_isolamento ON cargos;
CREATE POLICY p_cargos_isolamento ON cargos
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id() AND usuario_possui_acesso_corporativo());

-- Cargos Permissões (Isolamento indireto via cargos.empresa_id)
ALTER TABLE cargos_permissoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE cargos_permissoes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_cargos_permissoes_isolamento ON cargos_permissoes;
CREATE POLICY p_cargos_permissoes_isolamento ON cargos_permissoes
  USING (EXISTS (SELECT 1 FROM cargos WHERE cargos.id = cargos_permissoes.cargo_id AND cargos.empresa_id = current_empresa_id()))
  WITH CHECK (
    EXISTS (SELECT 1 FROM cargos WHERE cargos.id = cargos_permissoes.cargo_id AND cargos.empresa_id = current_empresa_id())
    AND usuario_possui_acesso_corporativo()
  );

-- Usuários Filiais
ALTER TABLE usuarios_filiais ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuarios_filiais FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_usuarios_filiais_isolamento ON usuarios_filiais;
CREATE POLICY p_usuarios_filiais_isolamento ON usuarios_filiais
  USING (
    empresa_id = current_empresa_id()
    AND (
      usuario_id = current_usuario_id()
      OR usuario_possui_acesso_corporativo()
    )
  )
  WITH CHECK (
    empresa_id = current_empresa_id()
    AND usuario_possui_acesso_corporativo()
  );

-- Usuários Filiais Permissões (Isolamento indireto via usuarios_filiais.empresa_id)
ALTER TABLE usuarios_filiais_permissoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuarios_filiais_permissoes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_usuarios_filiais_permissoes_isolamento ON usuarios_filiais_permissoes;
CREATE POLICY p_usuarios_filiais_permissoes_isolamento ON usuarios_filiais_permissoes
  USING (
    EXISTS (
      SELECT 1 FROM usuarios_filiais uf
      WHERE uf.id = usuarios_filiais_permissoes.usuario_filial_id
        AND uf.empresa_id = current_empresa_id()
        AND (
          uf.usuario_id = current_usuario_id()
          OR usuario_possui_acesso_corporativo()
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM usuarios_filiais uf
      WHERE uf.id = usuarios_filiais_permissoes.usuario_filial_id
        AND uf.empresa_id = current_empresa_id()
    )
    AND usuario_possui_acesso_corporativo()
  );

-- Dispositivos Autorizados
ALTER TABLE dispositivos_autorizados ENABLE ROW LEVEL SECURITY;
ALTER TABLE dispositivos_autorizados FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_dispositivos_isolamento ON dispositivos_autorizados;
CREATE POLICY p_dispositivos_isolamento ON dispositivos_autorizados
  USING (empresa_id = current_empresa_id() AND filial_autorizada(filial_id))
  WITH CHECK (empresa_id = current_empresa_id() AND filial_autorizada(filial_id));

-- Categorias de Produtos
ALTER TABLE categorias_produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE categorias_produtos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_categorias_isolamento ON categorias_produtos;
CREATE POLICY p_categorias_isolamento ON categorias_produtos
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id());

-- Produtos
ALTER TABLE produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE produtos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_produtos_isolamento ON produtos;
CREATE POLICY p_produtos_isolamento ON produtos
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id());

-- Códigos de Barras
ALTER TABLE produtos_codigos_barras ENABLE ROW LEVEL SECURITY;
ALTER TABLE produtos_codigos_barras FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_codigos_barras_isolamento ON produtos_codigos_barras;
CREATE POLICY p_codigos_barras_isolamento ON produtos_codigos_barras
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id());

-- Medicamentos Dados Farmacêuticos
ALTER TABLE medicamentos_dados_farmaceuticos ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicamentos_dados_farmaceuticos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_medicamentos_isolamento ON medicamentos_dados_farmaceuticos;
CREATE POLICY p_medicamentos_isolamento ON medicamentos_dados_farmaceuticos
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id());

-- Produtos Filiais
ALTER TABLE produtos_filiais ENABLE ROW LEVEL SECURITY;
ALTER TABLE produtos_filiais FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_produtos_filiais_isolamento ON produtos_filiais;
CREATE POLICY p_produtos_filiais_isolamento ON produtos_filiais
  USING (empresa_id = current_empresa_id() AND filial_autorizada(filial_id))
  WITH CHECK (empresa_id = current_empresa_id() AND filial_autorizada(filial_id));

-- Lotes
ALTER TABLE lotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE lotes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_lotes_isolamento ON lotes;
CREATE POLICY p_lotes_isolamento ON lotes
  USING (empresa_id = current_empresa_id() AND filial_autorizada(filial_id))
  WITH CHECK (empresa_id = current_empresa_id() AND filial_autorizada(filial_id));

-- Clientes
ALTER TABLE clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE clientes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_clientes_isolamento ON clientes;
CREATE POLICY p_clientes_isolamento ON clientes
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id());

-- Consentimentos LGPD
ALTER TABLE clientes_consentimentos_lgpd ENABLE ROW LEVEL SECURITY;
ALTER TABLE clientes_consentimentos_lgpd FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_consentimentos_isolamento ON clientes_consentimentos_lgpd;
CREATE POLICY p_consentimentos_isolamento ON clientes_consentimentos_lgpd
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id());

-- Caixas Sessões
ALTER TABLE caixas_sessoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE caixas_sessoes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_caixas_isolamento ON caixas_sessoes;
CREATE POLICY p_caixas_isolamento ON caixas_sessoes
  USING (empresa_id = current_empresa_id() AND filial_autorizada(filial_id))
  WITH CHECK (empresa_id = current_empresa_id() AND filial_autorizada(filial_id));

-- Vendas
ALTER TABLE vendas ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendas FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_vendas_isolamento ON vendas;
CREATE POLICY p_vendas_isolamento ON vendas
  USING (empresa_id = current_empresa_id() AND filial_autorizada(filial_id))
  WITH CHECK (empresa_id = current_empresa_id() AND filial_autorizada(filial_id));

-- Venda Itens
ALTER TABLE venda_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE venda_itens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_venda_itens_isolamento ON venda_itens;
CREATE POLICY p_venda_itens_isolamento ON venda_itens
  USING (empresa_id = current_empresa_id() AND filial_autorizada(filial_id))
  WITH CHECK (empresa_id = current_empresa_id() AND filial_autorizada(filial_id));

-- Vouchers (Origem em cancelamento - Isolamento por Empresa)
ALTER TABLE vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE vouchers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_vouchers_isolamento ON vouchers;
CREATE POLICY p_vouchers_isolamento ON vouchers
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id());

-- Histórico de Vouchers (Imutável)
ALTER TABLE vouchers_historico ENABLE ROW LEVEL SECURITY;
ALTER TABLE vouchers_historico FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_vouchers_hist_isolamento ON vouchers_historico;
CREATE POLICY p_vouchers_hist_isolamento ON vouchers_historico
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id());

-- Venda Pagamentos
ALTER TABLE venda_pagamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE venda_pagamentos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_venda_pagamentos_isolamento ON venda_pagamentos;
CREATE POLICY p_venda_pagamentos_isolamento ON venda_pagamentos
  USING (empresa_id = current_empresa_id() AND filial_autorizada(filial_id))
  WITH CHECK (empresa_id = current_empresa_id() AND filial_autorizada(filial_id));

-- Estoque Saldos
ALTER TABLE estoque_saldos ENABLE ROW LEVEL SECURITY;
ALTER TABLE estoque_saldos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_estoque_saldos_isolamento ON estoque_saldos;
CREATE POLICY p_estoque_saldos_isolamento ON estoque_saldos
  USING (empresa_id = current_empresa_id() AND filial_autorizada(filial_id))
  WITH CHECK (empresa_id = current_empresa_id() AND filial_autorizada(filial_id));

-- Estoque Reservas
ALTER TABLE estoque_reservas ENABLE ROW LEVEL SECURITY;
ALTER TABLE estoque_reservas FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_estoque_reservas_isolamento ON estoque_reservas;
CREATE POLICY p_estoque_reservas_isolamento ON estoque_reservas
  USING (empresa_id = current_empresa_id() AND filial_autorizada(filial_id))
  WITH CHECK (empresa_id = current_empresa_id() AND filial_autorizada(filial_id));

-- Estoque Movimentações (Livro-Razão Imutável)
ALTER TABLE estoque_movimentacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE estoque_movimentacoes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_estoque_movimentacoes_isolamento ON estoque_movimentacoes;
CREATE POLICY p_estoque_movimentacoes_isolamento ON estoque_movimentacoes
  USING (empresa_id = current_empresa_id() AND filial_autorizada(filial_id))
  WITH CHECK (empresa_id = current_empresa_id() AND filial_autorizada(filial_id));

-- Auditoria Logs (Trilha Forense Imutável)
ALTER TABLE auditoria_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE auditoria_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_auditoria_logs_isolamento ON auditoria_logs;
CREATE POLICY p_auditoria_logs_isolamento ON auditoria_logs
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id());

-- Sincronização Conflitos (Histórico Imutável)
ALTER TABLE sincronizacao_offline_conflitos ENABLE ROW LEVEL SECURITY;
ALTER TABLE sincronizacao_offline_conflitos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_conflitos_isolamento ON sincronizacao_offline_conflitos;
CREATE POLICY p_conflitos_isolamento ON sincronizacao_offline_conflitos
  USING (empresa_id = current_empresa_id())
  WITH CHECK (empresa_id = current_empresa_id());

-- ------------------------------------------------------------------------------
-- 3. Concessão de Privilégios ao Papel da Aplicação (farmapro_app)
-- ------------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO farmapro_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO farmapro_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO farmapro_app;

-- Concessão explícita de execução das funções de contexto de tenant
GRANT EXECUTE ON FUNCTION current_empresa_id() TO farmapro_app;
GRANT EXECUTE ON FUNCTION current_filial_id() TO farmapro_app;
GRANT EXECUTE ON FUNCTION current_usuario_id() TO farmapro_app;

-- Padrões para tabelas e sequências criadas futuramente
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO farmapro_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO farmapro_app;

-- ------------------------------------------------------------------------------
-- 4. Imutabilidade Estrita de Registros Históricos e Livro-Razão (Append-Only)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION impedir_alteracao_registro_imutavel()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Operação não permitida: a tabela % é estritamente imutável (append-only).', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql SET search_path = pg_catalog, public;

DROP TRIGGER IF EXISTS trg_bloquear_mutacao_auditoria_logs ON auditoria_logs;
CREATE TRIGGER trg_bloquear_mutacao_auditoria_logs
  BEFORE UPDATE OR DELETE ON auditoria_logs
  FOR EACH ROW EXECUTE FUNCTION impedir_alteracao_registro_imutavel();

DROP TRIGGER IF EXISTS trg_bloquear_mutacao_estoque_movimentacoes ON estoque_movimentacoes;
CREATE TRIGGER trg_bloquear_mutacao_estoque_movimentacoes
  BEFORE UPDATE OR DELETE ON estoque_movimentacoes
  FOR EACH ROW EXECUTE FUNCTION impedir_alteracao_registro_imutavel();

DROP TRIGGER IF EXISTS trg_bloquear_mutacao_vouchers_historico ON vouchers_historico;
CREATE TRIGGER trg_bloquear_mutacao_vouchers_historico
  BEFORE UPDATE OR DELETE ON vouchers_historico
  FOR EACH ROW EXECUTE FUNCTION impedir_alteracao_registro_imutavel();

DROP TRIGGER IF EXISTS trg_bloquear_mutacao_sincronizacao_conflitos ON sincronizacao_offline_conflitos;
CREATE TRIGGER trg_bloquear_mutacao_sincronizacao_conflitos
  BEFORE UPDATE OR DELETE ON sincronizacao_offline_conflitos
  FOR EACH ROW EXECUTE FUNCTION impedir_alteracao_registro_imutavel();

-- Revogação estrita de privilégios de UPDATE e DELETE para a role farmapro_app
REVOKE UPDATE, DELETE ON auditoria_logs FROM farmapro_app;
REVOKE UPDATE, DELETE ON estoque_movimentacoes FROM farmapro_app;
REVOKE UPDATE, DELETE ON vouchers_historico FROM farmapro_app;
REVOKE UPDATE, DELETE ON sincronizacao_offline_conflitos FROM farmapro_app;

