import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('FarmaPro — Etapa 08: Auditoria Definitiva de Autorização Multi-Filial e Credenciais (12 Cenários Obrigatórios)', () => {
  let db: PGlite;

  // Identificadores de Teste
  const empA = '11111111-1111-4111-a111-111111111111';
  const filA1 = '11111111-aaaa-4111-a111-aaaaaaaaaaaa';
  const filA2 = '11111111-bbbb-4111-a111-bbbbbbbbbbbb';
  const userA = '11111111-cccc-4111-a111-cccccccccccc'; // Colaborador Filial A1
  const userB = '11111111-dddd-4111-a111-dddddddddddd'; // Colaborador Filial A1
  const userAdmin = '11111111-9999-4111-a111-999999999999'; // Administrador Corporativo
  const dispA1 = '11111111-eeee-4111-a111-eeeeeeeeeeee';
  const dispA2 = '11111111-eeee-4111-a111-eeeeeeeeeeea';

  const empB = '22222222-2222-4222-b222-222222222222';
  const filB1 = '22222222-aaaa-4222-b222-aaaaaaaaaaaa';
  const userC = '22222222-cccc-4222-b222-cccccccccccc';

  const cargoAtendenteA = '11111111-ffff-4111-a111-ffffffffffff';
  const cargoAtendenteB = '22222222-ffff-4222-b222-ffffffffffff';
  const cargoAdminA = '11111111-ffff-4111-a111-aaaaaaaaaaaa';

  const sessaoA = 'aaaaaaaa-1111-4000-8000-000000000001';
  const sessaoB = 'bbbbbbbb-2222-4000-8000-000000000002';
  const pinA = 'aaaaaaaa-3333-4000-8000-000000000001';
  const pinB = 'bbbbbbbb-4444-4000-8000-000000000002';

  const prodA = 'fa111111-1111-4000-8000-000000000001';
  const loteA1 = 'fa111111-2222-4000-8000-000000000001';
  const loteA2 = 'fa111111-2222-4000-8000-000000000002';
  const caixaA1 = 'fa111111-3333-4000-8000-000000000001';
  const caixaA2 = 'fa111111-3333-4000-8000-000000000002';
  const vendaA1 = 'fa111111-4444-4000-8000-000000000001';
  const vendaA2 = 'fa111111-4444-4000-8000-000000000002';

  // UUIDs das 7 tabelas imutáveis
  const idLog = 'fa000000-1111-4000-8000-000000000001';
  const idEstoqueMov = 'fa000000-2222-4000-8000-000000000002';
  const idVoucherHist = 'fa000000-3333-4000-8000-000000000003';
  const idSyncConflito = 'fa000000-4444-4000-8000-000000000004';
  const idPedCompraHist = 'fa000000-5555-4000-8000-000000000005';
  const idRecDivHist = 'fa000000-6666-4000-8000-000000000006';
  const idTentativaAcesso = 'fa000000-7777-4000-8000-000000000007';

  before(async () => {
    db = new PGlite();

    // 1. Executar as 15 migrações oficiais
    const migrationsDir = path.resolve(__dirname, '../../../database/migrations');
    const arquivosMigracao = [
      '001_extensoes_e_funcoes_base.sql',
      '002_tabelas_multiempresa_e_acesso.sql',
      '003_tabelas_produtos_medicamentos_e_lotes.sql',
      '004_tabelas_clientes_e_lgpd.sql',
      '005_tabelas_caixas_e_vendas.sql',
      '006_tabelas_estoque_e_movimentacoes.sql',
      '007_tabelas_auditoria_e_offline.sql',
      '008_politicas_rls_e_seguranca.sql',
      '009_tabelas_autenticacao_e_sessoes.sql',
      '010_tabelas_caixas_movimentacoes.sql',
      '011_tabelas_inventarios_e_ajustes.sql',
      '012_tabelas_fornecedores_e_pedidos_compra.sql',
      '013_tabelas_recebimento_e_nfe.sql',
      '014_tabelas_pre_venda_balcao.sql',
      '015_matricula_e_senha_operacional.sql',
    ];

    for (const arq of arquivosMigracao) {
      const fullPath = path.join(migrationsDir, arq);
      if (fs.existsSync(fullPath)) {
        const sql = fs.readFileSync(fullPath, 'utf-8');
        await db.exec(sql);
      }
    }

    // 2. Carga estrutural de teste
    await db.exec(`
      -- Empresas
      INSERT INTO empresas (id, razao_social, nome_fantasia, cnpj, email_contato, telefone_contato)
      VALUES 
        ('${empA}', 'Farma Alpha Ltda', 'Alpha Farma', '11111111000111', 'contato@alpha.com', '11999990001'),
        ('${empB}', 'Farma Beta Ltda', 'Beta Farma', '22222222000122', 'contato@beta.com', '21999990002');

      -- Filiais Empresa A e B
      INSERT INTO filiais (id, empresa_id, codigo_filial, nome, cnpj, logradouro, numero, bairro, cidade, uf, cep, telefone, e_matriz)
      VALUES 
        ('${filA1}', '${empA}', 'FIL-01', 'Alpha Centro', '11111111000111', 'Rua A', '100', 'Centro', 'SP', 'SP', '01001000', '11999990001', TRUE),
        ('${filA2}', '${empA}', 'FIL-02', 'Alpha Jardins', '11111111000222', 'Rua B', '200', 'Jardins', 'SP', 'SP', '01401000', '11999990002', FALSE),
        ('${filB1}', '${empB}', 'FIL-B1', 'Beta Matriz', '22222222000122', 'Rua C', '300', 'Centro', 'RJ', 'RJ', '20000000', '21999990002', TRUE);

      -- Cargos
      INSERT INTO cargos (id, empresa_id, nome, nivel_acesso, status)
      VALUES 
        ('${cargoAtendenteA}', '${empA}', 'Atendente', 'ATENDENTE', 'ATIVO'),
        ('${cargoAdminA}', '${empA}', 'Diretor Geral', 'ADMIN', 'ATIVO'),
        ('${cargoAtendenteB}', '${empB}', 'Atendente', 'ATENDENTE', 'ATIVO');

      -- Dispositivos Terminais
      INSERT INTO dispositivos_autorizados (id, empresa_id, filial_id, identificador_hardware, nome_terminal, numero_serie_caixa, tipo_dispositivo, token_acesso_hash, ativo)
      VALUES 
        ('${dispA1}', '${empA}', '${filA1}', 'HW-TEST-001', 'Caixa 01', 'SERIE-001', 'DESKTOP_PDV', 'hash_token_disp1', TRUE),
        ('${dispA2}', '${empA}', '${filA2}', 'HW-TEST-002', 'Caixa 02', 'SERIE-002', 'DESKTOP_PDV', 'hash_token_disp2', TRUE);

      -- Usuários
      INSERT INTO usuarios (id, nome, email, cpf, hash_senha, e_responsavel_tecnico)
      VALUES 
        ('${userA}', 'Operador Alpha 1', 'userA@alpha.com', '11111111111', 'hash_a', FALSE),
        ('${userB}', 'Operador Alpha 2', 'userB@alpha.com', '22222222222', 'hash_b', FALSE),
        ('${userAdmin}', 'Admin Geral Alpha', 'admin@alpha.com', '99999999999', 'hash_admin', FALSE),
        ('${userC}', 'Operador Beta', 'userC@beta.com', '33333333333', 'hash_c', FALSE);

      -- Vínculos de Empresa
      INSERT INTO usuarios_empresas (usuario_id, empresa_id, papel_empresa)
      VALUES 
        ('${userA}', '${empA}', 'COLABORADOR'),
        ('${userB}', '${empA}', 'COLABORADOR'),
        ('${userAdmin}', '${empA}', 'ADMINISTRADOR'),
        ('${userC}', '${empB}', 'COLABORADOR');

      -- Vínculos de Filial
      INSERT INTO usuarios_filiais (usuario_id, filial_id, empresa_id, cargo_id, status)
      VALUES 
        ('${userA}', '${filA1}', '${empA}', '${cargoAtendenteA}', 'ATIVO'),
        ('${userB}', '${filA1}', '${empA}', '${cargoAtendenteA}', 'ATIVO'),
        ('${userAdmin}', '${filA1}', '${empA}', '${cargoAdminA}', 'ATIVO'),
        ('${userC}', '${filB1}', '${empB}', '${cargoAtendenteB}', 'ATIVO');

      -- Sessões JWT
      INSERT INTO usuarios_sessoes (id, usuario_id, empresa_id, filial_id, refresh_token_hash, expira_em)
      VALUES 
        ('${sessaoA}', '${userA}', '${empA}', '${filA1}', 'token_hash_a_secreto', NOW() + INTERVAL '7 days'),
        ('${sessaoB}', '${userB}', '${empA}', '${filA1}', 'token_hash_b_secreto', NOW() + INTERVAL '7 days');

      -- PINs operacionais
      INSERT INTO usuarios_pins (id, usuario_id, empresa_id, filial_id, dispositivo_id, pin_hash, ativo)
      VALUES 
        ('${pinA}', '${userA}', '${empA}', '${filA1}', '${dispA1}', 'pin_hash_a_secreto', TRUE),
        ('${pinB}', '${userB}', '${empA}', '${filA1}', '${dispA1}', 'pin_hash_b_secreto', TRUE);

      -- Produto, Configurações de Filiais e Lotes
      INSERT INTO produtos (id, empresa_id, nome_comercial, fabricante, apresentacao, tipo_produto, status)
      VALUES ('${prodA}', '${empA}', 'Amoxicilina 500mg', 'EMS', '30 cp', 'MEDICAMENTO_GENERICO', 'ATIVO');

      INSERT INTO produtos_filiais (empresa_id, filial_id, produto_id, preco_custo_centavos, preco_venda_centavos)
      VALUES 
        ('${empA}', '${filA1}', '${prodA}', 1000, 2500),
        ('${empA}', '${filA2}', '${prodA}', 1000, 2500);

      INSERT INTO lotes (id, empresa_id, filial_id, produto_id, numero_lote, data_fabricacao, data_validade, quantidade_recebida, quantidade_disponivel, status)
      VALUES 
        ('${loteA1}', '${empA}', '${filA1}', '${prodA}', 'LOTE-A1', '2024-01-01', '2028-12-31', 100, 100, 'ATIVO'),
        ('${loteA2}', '${empA}', '${filA2}', '${prodA}', 'LOTE-A2', '2024-01-01', '2028-12-31', 100, 100, 'ATIVO');

      -- Sessões de Caixa e Vendas em Filial A1 e A2
      INSERT INTO caixas_sessoes (id, empresa_id, filial_id, dispositivo_id, operador_abertura_id, saldo_inicial_centavos, status)
      VALUES 
        ('${caixaA1}', '${empA}', '${filA1}', '${dispA1}', '${userA}', 10000, 'ABERTO'),
        ('${caixaA2}', '${empA}', '${filA2}', '${dispA2}', '${userAdmin}', 10000, 'ABERTO');

      INSERT INTO vendas (id, empresa_id, filial_id, caixa_sessao_id, dispositivo_id, operador_id, numero_cupom_sequencial, serie_terminal, subtotal_centavos, total_centavos, status)
      VALUES 
        ('${vendaA1}', '${empA}', '${filA1}', '${caixaA1}', '${dispA1}', '${userA}', '000001', 'TERM-01', 5000, 5000, 'CONCLUIDA'),
        ('${vendaA2}', '${empA}', '${filA2}', '${caixaA2}', '${dispA2}', '${userAdmin}', '000002', 'TERM-02', 8000, 8000, 'CONCLUIDA');

      -- Vouchers
      INSERT INTO vouchers (id, empresa_id, filial_id, codigo, valor_centavos, venda_origem_id, motivo_cancelamento_origem, emitido_por_id, autorizado_por_id, status)
      VALUES ('fa000000-3333-4000-8000-000000000000', '${empA}', '${filA1}', 'VOUCHER-001', 5000, '${vendaA1}', 'CANCELAMENTO TESTE', '${userA}', '${userAdmin}', 'DISPONIVEL');

      -- Fornecedor e Pedido de Compra
      INSERT INTO fornecedores (id, empresa_id, razao_social, nome_fantasia, cnpj, email)
      VALUES ('fa000000-5555-4000-8000-000000000000', '${empA}', 'Distribuidora Farma SA', 'Distribuidora Alpha', '33333333000133', 'pedidos@dist.com');

      INSERT INTO pedidos_compra (id, empresa_id, fornecedor_id, numero_pedido, numero_sequencial, criado_por_id, valor_subtotal_centavos, valor_total_centavos, status)
      VALUES ('fa000000-5555-4000-8000-000000000001', '${empA}', 'fa000000-5555-4000-8000-000000000000', 'PED-001', 1, '${userA}', 10000, 10000, 'RASCUNHO');

      -- Recebimento de Mercadorias
      INSERT INTO recebimentos_mercadorias (id, empresa_id, filial_id, numero_recebimento, numero_sequencial, conferido_por_id, status)
      VALUES ('fa000000-6666-4000-8000-000000000000', '${empA}', '${filA1}', 'REC-001', 1, '${userA}', 'CONCLUIDO');

      -- População das SETE tabelas imutáveis para testes
      -- 1. auditoria_logs
      INSERT INTO auditoria_logs (id, empresa_id, filial_id, usuario_id, operacao, tabela_afetada, registro_afetado_id)
      VALUES ('${idLog}', '${empA}', '${filA1}', '${userA}', 'LOGIN_SUCESSO', 'usuarios', '${userA}');

      -- 2. estoque_movimentacoes
      INSERT INTO estoque_movimentacoes (id, empresa_id, filial_id, produto_id, lote_id, tipo_movimentacao, quantidade, saldo_anterior, saldo_posterior, usuario_id)
      VALUES ('${idEstoqueMov}', '${empA}', '${filA1}', '${prodA}', '${loteA1}', 'ENTRADA_COMPRA_NFE', 100, 0, 100, '${userA}');

      -- 3. vouchers_historico
      INSERT INTO vouchers_historico (id, empresa_id, filial_id, voucher_id, operacao, status_anterior, status_novo, operador_id)
      VALUES ('${idVoucherHist}', '${empA}', '${filA1}', 'fa000000-3333-4000-8000-000000000000', 'EMISSAO', NULL, 'DISPONIVEL', '${userA}');

      -- 4. sincronizacao_offline_conflitos
      INSERT INTO sincronizacao_offline_conflitos (id, empresa_id, filial_id, dispositivo_id, entidade_tipo, id_offline_uuid, dados_payload, tipo_conflito, resolucao_adotada)
      VALUES ('${idSyncConflito}', '${empA}', '${filA1}', '${dispA1}', 'VENDA', gen_random_uuid(), '{}'::jsonb, 'ESTOQUE_INSUFICIENTE_OFFLINE', 'PENDENTE_INTERVENCAO');

      -- 5. pedidos_compra_historico
      INSERT INTO pedidos_compra_historico (id, empresa_id, pedido_id, status_anterior, status_novo, usuario_id)
      VALUES ('${idPedCompraHist}', '${empA}', 'fa000000-5555-4000-8000-000000000001', 'RASCUNHO', 'ENVIADO', '${userA}');

      -- 6. recebimento_divergencias_historico
      INSERT INTO recebimento_divergencias_historico (id, empresa_id, recebimento_id, tipo_divergencia, status, usuario_id, justificativa)
      VALUES ('${idRecDivHist}', '${empA}', 'fa000000-6666-4000-8000-000000000000', 'QUANTIDADE_A_MENOR', 'REGISTRADA', '${userA}', 'Faltou 1 caixa na entrega');

      -- 7. tentativas_acesso_operacional
      INSERT INTO tentativas_acesso_operacional (id, empresa_id, filial_id, matricula, estacao, sucesso, motivo_falha)
      VALUES ('${idTentativaAcesso}', '${empA}', '${filA1}', 'MAT-001', 'CAIXA', TRUE, NULL);
    `);
  });

  after(async () => {
    await db.close();
  });

  it('1. Funcionário da Filial A com contexto válido consulta normalmente dados de sua filial', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userA}', true);
      SELECT set_config('app.current_filial_id', '${filA1}', true);
    `);
    const resVendas = await db.query(`SELECT id, filial_id FROM vendas;`);
    const resLotes = await db.query(`SELECT id, filial_id FROM lotes;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resVendas.rows.length, 1, 'Deve enxergar apenas a venda da sua filial');
    assert.strictEqual(resVendas.rows[0]?.filial_id, filA1);
    assert.strictEqual(resLotes.rows.length, 1, 'Deve enxergar apenas o lote da sua filial');
    assert.strictEqual(resLotes.rows[0]?.filial_id, filA1);
  });

  it('2. Funcionário da Filial A com contexto de filial NULL não recebe acesso ampliado (negação total)', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userA}', true);
      SELECT set_config('app.current_filial_id', '', true); -- Contexto de filial NULL
    `);
    const resVendas = await db.query(`SELECT id FROM vendas;`);
    const resLotes = await db.query(`SELECT id FROM lotes;`);
    const resCaixas = await db.query(`SELECT id FROM caixas_sessoes;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resVendas.rows.length, 0, 'Usuário comum com filial NULL deve retornar ZERO vendas');
    assert.strictEqual(resLotes.rows.length, 0, 'Usuário comum com filial NULL deve retornar ZERO lotes');
    assert.strictEqual(resCaixas.rows.length, 0, 'Usuário comum com filial NULL deve retornar ZERO caixas');
  });

  it('3. Funcionário da Filial A1 não consegue consultar dados da Filial A2', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userA}', true);
      SELECT set_config('app.current_filial_id', '${filA1}', true);
    `);
    const resOutraFilial = await db.query(`SELECT id FROM vendas WHERE filial_id = '${filA2}';`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resOutraFilial.rows.length, 0, 'Operador da Filial A1 não pode visualizar vendas da Filial A2');

    // Tentativa de spoofing de filial no set_config
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userA}', true);
      SELECT set_config('app.current_filial_id', '${filA2}', true); -- Tenta forçar filial A2
    `);
    const resSpoofing = await db.query(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resSpoofing.rows.length, 0, 'Spoofing de filial é bloqueado porque userA não possui vínculo com A2');
  });

  it('4. Funcionário da Filial A1 é impedido de inserir registros na Filial A2', async () => {
    let falhouInsert = false;
    const novaVendaA2 = 'fa000000-8888-4000-8000-000000000002';
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_usuario_id', '${userA}', true);
        SELECT set_config('app.current_filial_id', '${filA1}', true);
        INSERT INTO vendas (id, empresa_id, filial_id, caixa_sessao_id, dispositivo_id, operador_id, numero_cupom_sequencial, serie_terminal, subtotal_centavos, total_centavos, status)
        VALUES ('${novaVendaA2}', '${empA}', '${filA2}', '${caixaA1}', '${dispA1}', '${userA}', '000099', 'TERM-01', 2000, 2000, 'CONCLUIDA');
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
      falhouInsert = true;
    }

    assert.strictEqual(falhouInsert, true, 'WITH CHECK deve impedir inserção de venda para outra filial');
  });

  it('5. Funcionário da Filial A1 é impedido de transferir registro para a Filial A2', async () => {
    let falhouUpdate = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_usuario_id', '${userA}', true);
        SELECT set_config('app.current_filial_id', '${filA1}', true);
        UPDATE vendas SET filial_id = '${filA2}' WHERE id = '${vendaA1}';
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
      falhouUpdate = true;
    }

    assert.strictEqual(falhouUpdate, true, 'WITH CHECK deve impedir transferência de registros para outra filial');
  });

  it('6. Usuário corporativo autorizado opera em várias filiais da empresa', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userAdmin}', true);
      SELECT set_config('app.current_filial_id', '', true); -- Contexto corporativo (todas as filiais)
    `);
    const resVendas = await db.query(`SELECT id, filial_id FROM vendas ORDER BY filial_id;`);
    const resFiliais = await db.query(`SELECT id FROM filiais WHERE empresa_id = '${empA}';`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resVendas.rows.length, 2, 'Administrador corporativo deve enxergar vendas de ambas as filiais');
    assert.strictEqual(resFiliais.rows.length, 2, 'Administrador corporativo deve enxergar todas as filiais');
  });

  it('7. Usuário sem autorização tentando simular contexto corporativo é barrado', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userA}', true); -- Usuário comum
      SELECT set_config('app.current_filial_id', '', true); -- Tenta simular corporativo
    `);
    const resConsultas = await db.query(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resConsultas.rows.length, 0, 'Tentativa de simular corporativo por colaborador comum retorna ZERO registros');

    let falhaMutacao = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_usuario_id', '${userA}', true);
        SELECT set_config('app.current_filial_id', '', true);
        INSERT INTO filiais (id, empresa_id, codigo_filial, nome, cnpj, logradouro, numero, bairro, cidade, uf, cep, telefone)
        VALUES (gen_random_uuid(), '${empA}', 'FIL-FRAUDE', 'Fraude', '11111111000999', 'Rua X', '1', 'B', 'SP', 'SP', '01000000', '11999999999');
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
      falhaMutacao = true;
    }
    assert.strictEqual(falhaMutacao, true, 'Colaborador comum não pode criar filiais');
  });

  it('8. Administrador tentando consultar hash de PIN de outro funcionário recebe ZERO registros', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userAdmin}', true);
    `);
    // Admin tenta consultar diretamente a tabela usuarios_pins para ver o PIN de userA
    const resPinAlheio = await db.query(`SELECT pin_hash FROM usuarios_pins WHERE usuario_id = '${userA}';`);
    // Admin consulta a view administrativa segura
    const resViewAdmin = await db.query(`SELECT id, usuario_id, ativo, tentativas_falhas FROM vw_usuarios_pins_status WHERE usuario_id = '${userA}';`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resPinAlheio.rows.length, 0, 'Admin NÃO pode ler o hash de PIN de outros funcionários via SELECT');
    assert.strictEqual(resViewAdmin.rows.length, 1, 'Admin pode verificar status e falhas via view administrativa segura');
  });

  it('9. Administrador tentando consultar token de sessão de outro funcionário recebe ZERO registros', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userAdmin}', true);
    `);
    // Admin tenta consultar diretamente usuarios_sessoes
    const resSessaoAlheia = await db.query(`SELECT refresh_token_hash FROM usuarios_sessoes WHERE usuario_id = '${userA}';`);
    // Admin consulta a view administrativa segura
    const resViewAdmin = await db.query(`SELECT id, usuario_id, dispositivo_id, expira_em FROM vw_sessoes_ativas_administrativas WHERE usuario_id = '${userA}';`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resSessaoAlheia.rows.length, 0, 'Admin NÃO pode ler o token secreto de outros funcionários via SELECT');
    assert.strictEqual(resViewAdmin.rows.length, 1, 'Admin pode auditar metadados de sessão via view administrativa segura');
  });

  it('10. Redefinição controlada de PIN operacional através de procedimento seguro', async () => {
    // 1. Administrador executa a redefinição controlada
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userAdmin}', true);
      SELECT redefinir_pin_operacional_seguro('${userA}', '${dispA1}', 'novo_hash_seguro_123');
      COMMIT;
    `);

    // Valida que o PIN foi atualizado e auditoria gerada
    const checkPin = await db.query(`SELECT pin_hash, tentativas_falhas FROM usuarios_pins WHERE id = '${pinA}';`);
    assert.strictEqual(checkPin.rows[0]?.pin_hash, 'novo_hash_seguro_123');
    assert.strictEqual(checkPin.rows[0]?.tentativas_falhas, 0);

    const checkLog = await db.query(`
      SELECT operacao, tabela_afetada, registro_afetado_id 
      FROM auditoria_logs 
      WHERE tabela_afetada = 'usuarios_pins' AND registro_afetado_id = '${userA}'
      ORDER BY criado_em DESC LIMIT 1;
    `);
    assert.strictEqual(checkLog.rows[0]?.operacao, 'UPDATE');

    // 2. Colaborador comum B tentando redefinir PIN de A é rejeitado
    let falhouRedefinicaoComum = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_usuario_id', '${userB}', true);
        SELECT redefinir_pin_operacional_seguro('${userA}', '${dispA1}', 'pin_hacker');
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
      falhouRedefinicaoComum = true;
    }
    assert.strictEqual(falhouRedefinicaoComum, true, 'Colaborador comum não pode redefinir o PIN de outro colaborador');
  });

  it('11. Validação individual de imutabilidade (UPDATE e DELETE) em CADA UMA das 7 tabelas', async () => {
    const tabelas = [
      { nome: 'auditoria_logs', id: idLog, updateQuery: `UPDATE auditoria_logs SET operacao = 'LOGIN_FALHA' WHERE id = '${idLog}';`, deleteQuery: `DELETE FROM auditoria_logs WHERE id = '${idLog}';` },
      { nome: 'estoque_movimentacoes', id: idEstoqueMov, updateQuery: `UPDATE estoque_movimentacoes SET quantidade = 9999 WHERE id = '${idEstoqueMov}';`, deleteQuery: `DELETE FROM estoque_movimentacoes WHERE id = '${idEstoqueMov}';` },
      { nome: 'vouchers_historico', id: idVoucherHist, updateQuery: `UPDATE vouchers_historico SET status_novo = 'CANCELADO_VOUCHER' WHERE id = '${idVoucherHist}';`, deleteQuery: `DELETE FROM vouchers_historico WHERE id = '${idVoucherHist}';` },
      { nome: 'sincronizacao_offline_conflitos', id: idSyncConflito, updateQuery: `UPDATE sincronizacao_offline_conflitos SET tipo_conflito = 'DUPLICIDADE_CHAVE_REJEITADA' WHERE id = '${idSyncConflito}';`, deleteQuery: `DELETE FROM sincronizacao_offline_conflitos WHERE id = '${idSyncConflito}';` },
      { nome: 'pedidos_compra_historico', id: idPedCompraHist, updateQuery: `UPDATE pedidos_compra_historico SET status_novo = 'CANCELADO' WHERE id = '${idPedCompraHist}';`, deleteQuery: `DELETE FROM pedidos_compra_historico WHERE id = '${idPedCompraHist}';` },
      { nome: 'recebimento_divergencias_historico', id: idRecDivHist, updateQuery: `UPDATE recebimento_divergencias_historico SET status = 'REJEITADA' WHERE id = '${idRecDivHist}';`, deleteQuery: `DELETE FROM recebimento_divergencias_historico WHERE id = '${idRecDivHist}';` },
      { nome: 'tentativas_acesso_operacional', id: idTentativaAcesso, updateQuery: `UPDATE tentativas_acesso_operacional SET sucesso = FALSE WHERE id = '${idTentativaAcesso}';`, deleteQuery: `DELETE FROM tentativas_acesso_operacional WHERE id = '${idTentativaAcesso}';` },
    ];

    for (const tab of tabelas) {
      // Teste de UPDATE
      let falhouUpdate = false;
      try {
        await db.exec(`
          BEGIN;
          SET LOCAL ROLE farmapro_app;
          SELECT set_config('app.current_empresa_id', '${empA}', true);
          SELECT set_config('app.current_usuario_id', '${userAdmin}', true);
          ${tab.updateQuery}
          COMMIT;
        `);
      } catch {
        await db.exec(`ROLLBACK;`);
        falhouUpdate = true;
      }
      assert.strictEqual(falhouUpdate, true, `UPDATE na tabela imutável ${tab.nome} deve ser rigorosamente bloqueado`);

      // Teste de DELETE
      let falhouDelete = false;
      try {
        await db.exec(`
          BEGIN;
          SET LOCAL ROLE farmapro_app;
          SELECT set_config('app.current_empresa_id', '${empA}', true);
          SELECT set_config('app.current_usuario_id', '${userAdmin}', true);
          ${tab.deleteQuery}
          COMMIT;
        `);
      } catch {
        await db.exec(`ROLLBACK;`);
        falhouDelete = true;
      }
      assert.strictEqual(falhouDelete, true, `DELETE na tabela imutável ${tab.nome} deve ser rigorosamente bloqueado`);
    }
  });

  it('12. Tentativas de contornar proteções DDL (DISABLE TRIGGER, DROP TRIGGER) pelo papel farmapro_app são bloqueadas', async () => {
    let falhouDisableTrigger = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        ALTER TABLE estoque_movimentacoes DISABLE TRIGGER ALL;
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
      falhouDisableTrigger = true;
    }
    assert.strictEqual(falhouDisableTrigger, true, 'farmapro_app não tem privilégio de desabilitar gatilhos de imutabilidade');

    let falhouDropTrigger = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        DROP TRIGGER trg_bloquear_mutacao_estoque_movimentacoes ON estoque_movimentacoes;
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
      falhouDropTrigger = true;
    }
    assert.strictEqual(falhouDropTrigger, true, 'farmapro_app não tem privilégio de excluir gatilhos');
  });
});
