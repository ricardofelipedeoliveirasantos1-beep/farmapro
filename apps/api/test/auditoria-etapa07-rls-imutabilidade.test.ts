import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('FarmaPro — Etapa 07: Auditoria de Políticas RLS, Sessões, PINs e Imutabilidade (12 Cenários Obrigatórios)', () => {
  let db: PGlite;

  // IDs de Teste
  const empA = '11111111-1111-4111-a111-111111111111';
  const filA1 = '11111111-aaaa-4111-a111-aaaaaaaaaaaa';
  const filA2 = '11111111-bbbb-4111-a111-bbbbbbbbbbbb';
  const userA = '11111111-cccc-4111-a111-cccccccccccc'; // Colaborador Filial A1
  const userB = '11111111-dddd-4111-a111-dddddddddddd'; // Colaborador Filial A1
  const userAdmin = '11111111-9999-4111-a111-999999999999'; // Administrador Corporativo
  const dispA1 = '11111111-eeee-4111-a111-eeeeeeeeeeee';

  const empB = '22222222-2222-4222-b222-222222222222';
  const filB1 = '22222222-aaaa-4222-b222-aaaaaaaaaaaa';
  const userC = '22222222-cccc-4222-b222-cccccccccccc';

  const cargoA = '11111111-ffff-4111-a111-ffffffffffff';
  const cargoB = '22222222-ffff-4222-b222-ffffffffffff';

  const sessaoA = 'aaaaaaaa-1111-4000-8000-000000000001';
  const sessaoB = 'bbbbbbbb-2222-4000-8000-000000000002';
  const pinA = 'aaaaaaaa-3333-4000-8000-000000000001';
  const pinB = 'bbbbbbbb-4444-4000-8000-000000000002';

  const prodA = 'fa111111-1111-4000-8000-000000000001';
  const loteA = 'fa111111-2222-4000-8000-000000000002';
  const caixaA1 = 'fa111111-3333-4000-8000-000000000003';
  const vendaA1 = 'fa111111-4444-4000-8000-000000000004';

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
        ('${cargoA}', '${empA}', 'Atendente', 'ATENDENTE', 'ATIVO'),
        ('${cargoB}', '${empB}', 'Atendente', 'ATENDENTE', 'ATIVO');

      -- Dispositivo Terminal
      INSERT INTO dispositivos_autorizados (id, empresa_id, filial_id, identificador_hardware, nome_terminal, numero_serie_caixa, tipo_dispositivo, token_acesso_hash, ativo)
      VALUES ('${dispA1}', '${empA}', '${filA1}', 'HW-TEST-001', 'Caixa 01', 'SERIE-001', 'DESKTOP_PDV', 'hash_token_disp', TRUE);

      -- Usuários
      INSERT INTO usuarios (id, nome, email, cpf, hash_senha, e_responsavel_tecnico)
      VALUES 
        ('${userA}', 'Operador Alpha 1', 'userA@alpha.com', '11111111111', 'hash_a', FALSE),
        ('${userB}', 'Operador Alpha 2', 'userB@alpha.com', '22222222222', 'hash_b', FALSE),
        ('${userAdmin}', 'Admin Alpha', 'admin@alpha.com', '99999999999', 'hash_admin', FALSE),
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
        ('${userA}', '${filA1}', '${empA}', '${cargoA}', 'ATIVO'),
        ('${userB}', '${filA1}', '${empA}', '${cargoA}', 'ATIVO'),
        ('${userC}', '${filB1}', '${empB}', '${cargoB}', 'ATIVO');

      -- Sessões JWT
      INSERT INTO usuarios_sessoes (id, usuario_id, empresa_id, filial_id, refresh_token_hash, expira_em)
      VALUES 
        ('${sessaoA}', '${userA}', '${empA}', '${filA1}', 'token_hash_a', NOW() + INTERVAL '7 days'),
        ('${sessaoB}', '${userB}', '${empA}', '${filA1}', 'token_hash_b', NOW() + INTERVAL '7 days');

      -- PINs operacionais
      INSERT INTO usuarios_pins (id, usuario_id, empresa_id, filial_id, dispositivo_id, pin_hash, ativo)
      VALUES 
        ('${pinA}', '${userA}', '${empA}', '${filA1}', '${dispA1}', 'pin_hash_a', TRUE),
        ('${pinB}', '${userB}', '${empA}', '${filA1}', '${dispA1}', 'pin_hash_b', TRUE);

      -- Produto e Lote
      INSERT INTO produtos (id, empresa_id, nome_comercial, fabricante, apresentacao, tipo_produto, status)
      VALUES ('${prodA}', '${empA}', 'Dipirona 500mg', 'EMS', '20 cp', 'MEDICAMENTO_REFERENCIA', 'ATIVO');

      INSERT INTO lotes (id, empresa_id, filial_id, produto_id, numero_lote, data_fabricacao, data_validade, quantidade_recebida, quantidade_disponivel, status)
      VALUES ('${loteA}', '${empA}', '${filA1}', '${prodA}', 'LOTE-001', '2024-01-01', '2028-12-31', 100, 100, 'ATIVO');

      -- Sessão de Caixa e Venda
      INSERT INTO caixas_sessoes (id, empresa_id, filial_id, dispositivo_id, operador_abertura_id, saldo_inicial_centavos, status)
      VALUES ('${caixaA1}', '${empA}', '${filA1}', '${dispA1}', '${userA}', 10000, 'ABERTO');

      INSERT INTO vendas (id, empresa_id, filial_id, caixa_sessao_id, dispositivo_id, operador_id, numero_cupom_sequencial, serie_terminal, subtotal_centavos, total_centavos, status)
      VALUES ('${vendaA1}', '${empA}', '${filA1}', '${caixaA1}', '${dispA1}', '${userA}', '000001', 'TERM-01', 5000, 5000, 'CONCLUIDA');

      -- Registros de Históricos Imutáveis
      INSERT INTO auditoria_logs (id, empresa_id, filial_id, usuario_id, operacao, tabela_afetada, registro_afetado_id)
      VALUES ('fa000000-1111-4000-8000-000000000001', '${empA}', '${filA1}', '${userA}', 'LOGIN_SUCESSO', 'usuarios', '${userA}');

      INSERT INTO estoque_movimentacoes (id, empresa_id, filial_id, produto_id, lote_id, tipo_movimentacao, quantidade, saldo_anterior, saldo_posterior, usuario_id)
      VALUES ('fa000000-2222-4000-8000-000000000002', '${empA}', '${filA1}', '${prodA}', '${loteA}', 'ENTRADA_COMPRA_NFE', 100, 0, 100, '${userA}');
    `);
  });

  after(async () => {
    await db.close();
  });

  it('1. Usuário sem contexto não consegue consultar sessões (negação por ausência de contexto)', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      -- NENHUM contexto de usuário definido
    `);
    const res = await db.query(`SELECT id FROM usuarios_sessoes;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(res.rows.length, 0, 'Sem current_usuario_id(), RLS deve retornar zero sessões');
  });

  it('2. Usuário sem contexto não consegue consultar PINs (negação por ausência de contexto)', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      -- NENHUM contexto de usuário definido
    `);
    const res = await db.query(`SELECT id FROM usuarios_pins;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(res.rows.length, 0, 'Sem current_usuario_id(), RLS deve retornar zero PINs');
  });

  it('3. Usuário A não consulta sessões do Usuário B', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userA}', true);
    `);
    const resPropria = await db.query(`SELECT id, usuario_id FROM usuarios_sessoes;`);
    const resOutro = await db.query(`SELECT id FROM usuarios_sessoes WHERE usuario_id = '${userB}';`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resPropria.rows.length, 1, 'Usuário A enxerga apenas sua própria sessão');
    assert.strictEqual(resPropria.rows[0]?.id, sessaoA);
    assert.strictEqual(resOutro.rows.length, 0, 'Usuário A não pode consultar a sessão do Usuário B');
  });

  it('4. Usuário A não consulta PINs do Usuário B', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userA}', true);
    `);
    const resProprio = await db.query(`SELECT id, usuario_id FROM usuarios_pins;`);
    const resOutro = await db.query(`SELECT id FROM usuarios_pins WHERE usuario_id = '${userB}';`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resProprio.rows.length, 1, 'Usuário A enxerga apenas seu próprio PIN');
    assert.strictEqual(resProprio.rows[0]?.id, pinA);
    assert.strictEqual(resOutro.rows.length, 0, 'Usuário A não pode consultar o PIN do Usuário B');
  });

  it('5. Usuário A não altera PIN do Usuário B', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userA}', true);
      UPDATE usuarios_pins SET pin_hash = 'pin_hacker' WHERE usuario_id = '${userB}';
      COMMIT;
    `);

    // Verificar fora da transação
    const check = await db.query(`SELECT pin_hash FROM usuarios_pins WHERE id = '${pinB}';`);
    assert.strictEqual(check.rows[0]?.pin_hash, 'pin_hash_b', 'PIN do Usuário B não pode ter sido modificado por A');
  });

  it('6. Usuário A não exclui registros de sessão do Usuário B', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userA}', true);
      DELETE FROM usuarios_sessoes WHERE usuario_id = '${userB}';
      COMMIT;
    `);

    // Verificar que a sessão de B permanece ativa
    const check = await db.query(`SELECT id FROM usuarios_sessoes WHERE id = '${sessaoB}';`);
    assert.strictEqual(check.rows.length, 1, 'Sessão do Usuário B não pode ter sido excluída por A');
  });

  it('7. farmapro_app não consegue excluir logs de auditoria (Imutabilidade)', async () => {
    let falhouExclusao = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        DELETE FROM auditoria_logs WHERE empresa_id = '${empA}';
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
      falhouExclusao = true;
    }

    assert.strictEqual(falhouExclusao, true, 'Tentativa de exclusão de logs de auditoria deve ser bloqueada por trigger de imutabilidade');
  });

  it('8. farmapro_app não consegue alterar históricos imutáveis (estoque_movimentacoes)', async () => {
    let falhouAlteracao = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        UPDATE estoque_movimentacoes SET quantidade = 99999 WHERE empresa_id = '${empA}';
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
      falhouAlteracao = true;
    }

    assert.strictEqual(falhouAlteracao, true, 'Tentativa de alteração no livro-razão de estoque deve ser rejeitada');
  });

  it('9. Operador de Filial A1 não insere registro na Filial A2 sem autorização (WITH CHECK estrito)', async () => {
    let falhouInsert = false;
    const novaVendaA2 = 'fa000000-5555-4000-8000-000000000005';

    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_usuario_id', '${userA}', true);
        SELECT set_config('app.current_filial_id', '${filA1}', true);
        -- Operador está na Filial A1, mas tenta inserir venda para a Filial A2
        INSERT INTO vendas (id, empresa_id, filial_id, caixa_sessao_id, dispositivo_id, operador_id, numero_cupom_sequencial, serie_terminal, subtotal_centavos, total_centavos, status)
        VALUES ('${novaVendaA2}', '${empA}', '${filA2}', '${caixaA1}', '${dispA1}', '${userA}', '000002', 'TERM-01', 1000, 1000, 'CONCLUIDA');
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
      falhouInsert = true;
    }

    assert.strictEqual(falhouInsert, true, 'WITH CHECK deve impedir que operador de uma filial insira vendas em outra filial');
  });

  it('10. Operador de Filial A1 não altera registro para a Filial A2 sem autorização (WITH CHECK estrito)', async () => {
    let falhouUpdate = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_usuario_id', '${userA}', true);
        SELECT set_config('app.current_filial_id', '${filA1}', true);
        -- Tenta alterar uma venda da sua filial A1 para a filial A2
        UPDATE vendas SET filial_id = '${filA2}' WHERE id = '${vendaA1}';
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
      falhouUpdate = true;
    }

    assert.strictEqual(falhouUpdate, true, 'WITH CHECK deve impedir transferência de registros para outra filial');
  });

  it('11. Operação corporativa autorizada (current_filial_id() IS NULL) continua funcionando entre filiais da mesma empresa', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userAdmin}', true);
      -- Sem filial no contexto (corporativo da matriz com usuário administrador)
    `);
    const resFiliais = await db.query(`SELECT id FROM filiais WHERE empresa_id = '${empA}';`);
    const resVendas = await db.query(`SELECT id FROM vendas WHERE empresa_id = '${empA}';`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resFiliais.rows.length, 2, 'Operação corporativa enxerga ambas as filiais da Empresa A');
    assert.strictEqual(resVendas.rows.length, 1, 'Operação corporativa enxerga vendas da Empresa A');
  });

  it('12. Rollback não deixa contexto ou dados parciais', async () => {
    const idTesteRollback = 'fa000000-9999-4000-8000-000000000099';
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_filial_id', '${filA1}', true);
        INSERT INTO vendas (id, empresa_id, filial_id, caixa_sessao_id, dispositivo_id, operador_id, numero_cupom_sequencial, serie_terminal, subtotal_centavos, total_centavos, status)
        VALUES ('${idTesteRollback}', '${empA}', '${filA1}', '${caixaA1}', '${dispA1}', '${userA}', '000099', 'TERM-01', 9999, 9999, 'CONCLUIDA');
        -- Provoca erro
        SELECT 1 / 0;
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
    }

    // Consulta fora da transação
    const check = await db.query(`SELECT id FROM vendas WHERE id = '${idTesteRollback}';`);
    assert.strictEqual(check.rows.length, 0, 'Venda criada antes do erro deve ter sido desfeita pelo rollback');

    // Contexto deve estar limpo
    const resContexto = await db.query<{ val: string }>(`SELECT current_setting('app.current_empresa_id', true) AS val;`);
    assert.ok(!resContexto.rows[0]?.val, 'Contexto de sessão deve estar vazio após ROLLBACK');
  });
});
