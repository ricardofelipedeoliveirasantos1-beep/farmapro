import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ContextoTenant } from '@farmapro/shared';
import { JwtService, PayloadAccessToken } from '../src/services/jwt.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('FarmaPro — Suíte Completa de Auditoria de Segurança Multi-Tenant e RLS (15 Cenários Oficiais)', () => {
  let db: PGlite;

  // IDs das Empresas de Teste
  const empA = '11111111-1111-4111-a111-111111111111';
  const filA = '11111111-aaaa-4111-a111-aaaaaaaaaaaa';
  const userA = '11111111-bbbb-4111-a111-bbbbbbbbbbbb';

  const empB = '22222222-2222-4222-b222-222222222222';
  const filB = '22222222-aaaa-4222-b222-aaaaaaaaaaaa';
  const userB = '22222222-bbbb-4222-b222-bbbbbbbbbbbb';

  const prodA = 'a1a1a1a1-1111-4111-a111-111111111111';
  const prodB = 'b2b2b2b2-2222-4222-b222-222222222222';

  before(async () => {
    db = new PGlite();

    // 1. Executar as 15 migrações do PostgreSQL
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
      '010_tabelas_compras_e_fornecedores.sql',
      '011_tabelas_fiscal_e_dfe.sql',
      '012_tabelas_notificacoes_e_alertas.sql',
      '013_tabelas_relatorios_e_bi.sql',
      '014_tabelas_integracoes_e_sync.sql',
      '015_tabelas_configuracoes_e_logs.sql',
    ];

    for (const arq of arquivosMigracao) {
      const fullPath = path.join(migrationsDir, arq);
      if (fs.existsSync(fullPath)) {
        const sql = fs.readFileSync(fullPath, 'utf-8');
        await db.exec(sql);
      }
    }

    // 2. Carga inicial de empresas, filiais, usuários e produtos de teste
    await db.exec(`
      -- Empresa A
      INSERT INTO empresas (id, razao_social, nome_fantasia, cnpj, email_contato, telefone_contato)
      VALUES ('${empA}', 'Farmácia Alpha Ltda', 'Alpha Farma', '11111111000111', 'contato@alpha.com', '11999990001');

      INSERT INTO filiais (id, empresa_id, codigo_filial, nome, cnpj, logradouro, numero, bairro, cidade, uf, cep, telefone, e_matriz)
      VALUES ('${filA}', '${empA}', 'FIL-01', 'Alpha Centro', '11111111000111', 'Rua A', '100', 'Centro', 'São Paulo', 'SP', '01001000', '11999990001', TRUE);

      INSERT INTO usuarios (id, nome, email, cpf, hash_senha, e_responsavel_tecnico)
      VALUES ('${userA}', 'Operador Alpha', 'alpha@farmapro.com', '11111111111', 'hash_alpha', TRUE);

      INSERT INTO usuarios_empresas (usuario_id, empresa_id, papel_empresa)
      VALUES ('${userA}', '${empA}', 'ADMINISTRADOR');

      INSERT INTO produtos (id, empresa_id, nome_comercial, nome_generico, fabricante, apresentacao, tipo_produto, status)
      VALUES ('${prodA}', '${empA}', 'Dipirona 500mg Alpha', 'Dipirona', 'EMS', '500mg 20 cp', 'MEDICAMENTO_REFERENCIA', 'ATIVO');

      -- Empresa B
      INSERT INTO empresas (id, razao_social, nome_fantasia, cnpj, email_contato, telefone_contato)
      VALUES ('${empB}', 'Farmácia Beta Ltda', 'Beta Farma', '22222222000122', 'contato@beta.com', '21999990002');

      INSERT INTO filiais (id, empresa_id, codigo_filial, nome, cnpj, logradouro, numero, bairro, cidade, uf, cep, telefone, e_matriz)
      VALUES ('${filB}', '${empB}', 'FIL-01', 'Beta Copacabana', '22222222000122', 'Av B', '200', 'Copacabana', 'Rio de Janeiro', 'RJ', '22070000', '21999990002', TRUE);

      INSERT INTO usuarios (id, nome, email, cpf, hash_senha, e_responsavel_tecnico)
      VALUES ('${userB}', 'Operador Beta', 'beta@farmapro.com', '22222222222', 'hash_beta', TRUE);

      INSERT INTO usuarios_empresas (usuario_id, empresa_id, papel_empresa)
      VALUES ('${userB}', '${empB}', 'ADMINISTRADOR');

      INSERT INTO produtos (id, empresa_id, nome_comercial, nome_generico, fabricante, apresentacao, tipo_produto, status)
      VALUES ('${prodB}', '${empB}', 'Amoxicilina 500mg Beta', 'Amoxicilina', 'Medley', '500mg 30 caps', 'MEDICAMENTO_GENERICO', 'ATIVO');
    `);
  });

  after(async () => {
    await db.close();
  });

  it('Cenário 1: Empresa A não enxerga produtos da Empresa B (SELECT com RLS)', async () => {
    // Sob papel farmapro_app com contexto da Empresa A
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
    `);
    const resA = await db.query(`SELECT id, nome_comercial, empresa_id FROM produtos;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resA.rows.length, 1, 'Empresa A deve enxergar exatamente 1 produto');
    assert.strictEqual(resA.rows[0]?.id, prodA, 'Produto enxergado deve ser o da Empresa A');
    assert.strictEqual(resA.rows[0]?.empresa_id, empA, 'Empresa_id deve corresponder à Empresa A');
  });

  it('Cenário 2: Empresa A não pode atualizar produtos da Empresa B (UPDATE com RLS afeta 0 linhas)', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      UPDATE produtos SET nome_comercial = 'Nome Hacker Injetado' WHERE id = '${prodB}';
      COMMIT;
    `);

    // Verificar se o produto da Empresa B permaneceu inalterado
    const checkB = await db.query(`
      SELECT nome_comercial FROM produtos WHERE id = '${prodB}';
    `);
    assert.strictEqual(checkB.rows[0]?.nome_comercial, 'Amoxicilina 500mg Beta', 'Nome do produto da Empresa B não pode ter sido alterado');
  });

  it('Cenário 3: Empresa A não pode excluir produtos da Empresa B (DELETE com RLS afeta 0 linhas)', async () => {
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      DELETE FROM produtos WHERE id = '${prodB}';
      COMMIT;
    `);

    // Verificar que o produto da Empresa B continua existindo no banco
    const checkB = await db.query(`
      SELECT id FROM produtos WHERE id = '${prodB}';
    `);
    assert.strictEqual(checkB.rows.length, 1, 'Produto da Empresa B deve continuar existindo após tentativa de exclusão');
  });

  it('Cenário 4: Requisição sem app.current_empresa_id retorna vazio (nunca dados de outra empresa)', async () => {
    // Consulta sob farmapro_app sem definir app.current_empresa_id
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
    `);
    const resVazio = await db.query(`SELECT id, nome_comercial FROM produtos;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resVazio.rows.length, 0, 'Sem contexto de empresa definido, RLS deve retornar zero registros');
  });

  it('Cenário 5: Requisição com JWT inválido é rejeitada antes de atingir o banco', async () => {
    // 1. Token forjado / adulterado
    const tokenInvalido = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.invalida_assinatura';
    const decodificadoInvalido = JwtService.verificarAccessToken(tokenInvalido);
    assert.strictEqual(decodificadoInvalido, null, 'JWT adulterado deve retornar null e ser rejeitado com 401');

    // 2. Token válido gera contexto tenant legítimo
    const payloadValido: PayloadAccessToken = {
      sub: userA,
      nome: 'Operador Alpha',
      email: 'alpha@farmapro.com',
      empresaId: empA,
      filialId: filA,
      papelEmpresa: 'ADMINISTRADOR',
      permissoes: ['pdv:acesso', 'pdv:vender'],
    };
    const tokenValido = JwtService.gerarAccessToken(payloadValido);
    const verificado = JwtService.verificarAccessToken(tokenValido);
    assert.ok(verificado, 'Token válido deve ser decodificado com sucesso');
    assert.strictEqual(verificado?.empresaId, empA, 'Token válido deve extrair a empresaId correta');
  });

  it('Cenário 6: Duas conexões / transações simultâneas não compartilham contexto (isolamento)', async () => {
    // Sessão A
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      CREATE TEMP TABLE sessao_a_resultado AS SELECT id FROM produtos;
      COMMIT;
    `);

    // Sessão B
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empB}', true);
      CREATE TEMP TABLE sessao_b_resultado AS SELECT id FROM produtos;
      COMMIT;
    `);

    const resA = await db.query(`SELECT id FROM sessao_a_resultado;`);
    const resB = await db.query(`SELECT id FROM sessao_b_resultado;`);

    assert.strictEqual(resA.rows.length, 1);
    assert.strictEqual(resA.rows[0]?.id, prodA, 'Sessão A enxerga apenas Produto A');

    assert.strictEqual(resB.rows.length, 1);
    assert.strictEqual(resB.rows[0]?.id, prodB, 'Sessão B enxerga apenas Produto B');

    // Limpeza de tabelas temporárias
    await db.exec(`DROP TABLE sessao_a_resultado; DROP TABLE sessao_b_resultado;`);
  });

  it('Cenário 7: Transação abortada (rollback) não persiste dados parciais', async () => {
    const idTesteRollback = '99999999-9999-4999-a999-999999999999';

    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        INSERT INTO produtos (id, empresa_id, nome_comercial, fabricante, apresentacao, tipo_produto, status)
        VALUES ('${idTesteRollback}', '${empA}', 'Produto Transacao Falha', 'Fabricante Teste', '100mg', 'MEDICAMENTO_GENERICO', 'ATIVO');
        -- Simulação de falha que provoca ROLLBACK
        SELECT 1 / 0;
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
    }

    // Consulta fora da transação
    const check = await db.query(`
      SELECT id FROM produtos WHERE id = '${idTesteRollback}';
    `);
    assert.strictEqual(check.rows.length, 0, 'Dado parcial inserido antes do erro deve sofrer rollback completo');
  });

  it('Cenário 8: Funções SECURITY DEFINER executam com search_path seguro e sem escalada', async () => {
    // Inspecionar as funções SECURITY DEFINER criadas na migração 001
    const res = await db.query<{ proname: string; prosecdef: boolean; proconfig: string[] }>(`
      SELECT proname, prosecdef, proconfig
      FROM pg_proc
      WHERE proname IN ('current_empresa_id', 'current_filial_id', 'current_usuario_id');
    `);

    assert.strictEqual(res.rows.length, 3, 'As 3 funções de contexto devem existir no catálogo pg_proc');
    for (const func of res.rows) {
      assert.strictEqual(func.prosecdef, true, `Função ${func.proname} deve ser SECURITY DEFINER`);
      assert.ok(
        func.proconfig && func.proconfig.some((c: string) => c.includes('search_path=pg_catalog, public') || c.includes('search_path=pg_catalog')),
        `Função ${func.proname} deve possuir search_path estrito configurado nos metadados proconfig`
      );
    }
  });

  it('Cenário 9: Tentativa de SQL Injection no contexto da empresa é imunizada (set_config parametrizado)', async () => {
    // Tentativa de injetar SQL string para bypassar RLS
    const payloadInjecao = `' OR 1=1 --`;

    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
    `);
    await db.query(`SELECT set_config('app.current_empresa_id', $1, true);`, [payloadInjecao]);
    const resInjecao = await db.query(`SELECT id, nome_comercial FROM produtos;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resInjecao.rows.length, 0, 'Tentativa de injeção no parâmetro de contexto não deve retornar nenhum dado');
  });

  it('Cenário 10: O papel farmapro_app não possui privilégio de superuser nem bypassrls', async () => {
    const resRole = await db.query<{
      rolname: string;
      rolsuper: boolean;
      rolinherit: boolean;
      rolcreaterole: boolean;
      rolcreatedb: boolean;
      rolcanlogin: boolean;
      rolbypassrls: boolean;
    }>(`
      SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolbypassrls
      FROM pg_roles
      WHERE rolname = 'farmapro_app';
    `);

    assert.strictEqual(resRole.rows.length, 1, 'Papel farmapro_app deve existir em pg_roles');
    const role = resRole.rows[0]!;
    assert.strictEqual(role.rolsuper, false, 'farmapro_app NÃO pode ser superuser');
    assert.strictEqual(role.rolbypassrls, false, 'farmapro_app NÃO pode possuir BYPASSRLS');
    assert.strictEqual(role.rolcanlogin, false, 'farmapro_app deve ser NOLOGIN');
    assert.strictEqual(role.rolinherit, false, 'farmapro_app deve ser NOINHERIT');
  });

  it('Cenário 11: Todas as rotas empresariais utilizam o helper (auditoria estática de código)', async () => {
    const routesDir = path.resolve(__dirname, '../src/routes');
    const routeFiles = fs.readdirSync(routesDir).filter((f: string) => f.endsWith('.routes.ts'));
    assert.ok(routeFiles.length >= 8, 'Devem existir ao menos 8 arquivos de rotas');

    for (const file of routeFiles) {
      const content = fs.readFileSync(path.join(routesDir, file), 'utf-8');
      assert.strictEqual(
        content.includes('pool.query'),
        false,
        `Arquivo de rota ${file} não pode conter chamadas diretas a pool.query`
      );
      assert.strictEqual(
        content.includes('pool.connect'),
        false,
        `Arquivo de rota ${file} não pode conter chamadas diretas a pool.connect`
      );
    }
  });

  it('Cenário 12: A aplicação não consegue executar consultas empresariais fora do contexto autorizado', async () => {
    const empresaInexistente = '99999999-0000-4000-a000-000000000000';
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empresaInexistente}', true);
    `);
    const res = await db.query(`SELECT id FROM produtos;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(res.rows.length, 0, 'Contexto não autorizado deve resultar em zero registros retornados');
  });

  it('Cenário 13: INSERT e UPDATE com WITH CHECK não permitem registrar entidade vinculada a outra empresa', async () => {
    let falhouComRLS = false;
    const novoProdutoId = '33333333-3333-4333-c333-333333333333';

    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        -- Tentativa de inserir com empresa_id da Empresa B estando autenticado na Empresa A
        INSERT INTO produtos (id, empresa_id, nome_comercial, fabricante, apresentacao, tipo_produto, status)
        VALUES ('${novoProdutoId}', '${empB}', 'Produto Infiltrado', 'Hack Lab', '50mg', 'MEDICAMENTO_GENERICO', 'ATIVO');
        COMMIT;
      `);
    } catch (err: unknown) {
      await db.exec(`ROLLBACK;`);
      falhouComRLS = true;
    }

    assert.strictEqual(falhouComRLS, true, 'INSERT com empresa_id diferente do contexto deve falhar por violação de RLS WITH CHECK');

    // Confirmar que o registro não foi persistido
    const check = await db.query(`SELECT id FROM produtos WHERE id = '${novoProdutoId}';`);
    assert.strictEqual(check.rows.length, 0, 'Registro com empresa divergente não pode ter sido salvo');
  });

  it('Cenário 14: Tabelas associativas não permitem atravessar os limites de empresas', async () => {
    // Criar um cargo na Empresa A e outro na Empresa B
    const cargoA = 'aaaaaaaa-1111-4111-a111-aaaaaaaaaaaa';
    const cargoB = 'bbbbbbbb-2222-4222-b222-bbbbbbbbbbbb';

    await db.exec(`
      INSERT INTO cargos (id, empresa_id, nome, nivel_hierarquico)
      VALUES 
        ('${cargoA}', '${empA}', 'Farmacêutico Alpha', 2),
        ('${cargoB}', '${empB}', 'Farmacêutico Beta', 2)
      ON CONFLICT DO NOTHING;
    `);

    // Tentar associar permissão ao cargo da Empresa B estando sob contexto da Empresa A
    let falhouAssociativa = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        INSERT INTO cargos_permissoes (cargo_id, permissao)
        VALUES ('${cargoB}', 'pdv:vender');
        COMMIT;
      `);
    } catch {
      await db.exec(`ROLLBACK;`);
      falhouAssociativa = true;
    }

    assert.strictEqual(falhouAssociativa, true, 'RLS com subquery EXISTS deve impedir manipulação associativa em cargos de outra empresa');
  });

  it('Cenário 15: Uma conexão reutilizada pelo pool não conserva contexto de requisição anterior', async () => {
    // 1. Transação 1: define contexto da Empresa A
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      COMMIT;
    `);

    // 2. Consulta 2 na mesma conexão logo após COMMIT sem novo contexto
    // Como is_local=true e a transação encerrou, o contexto deve ser vazio e a role volta ao padrão
    const resSetting = await db.query<{ valor: string }>(`
      SELECT current_setting('app.current_empresa_id', true) AS valor;
    `);
    const valor = resSetting.rows[0]?.valor;
    assert.ok(!valor || valor === '', 'A variável de configuração app.current_empresa_id deve ser limpa ao final da transação');

    // 3. Consulta sob farmapro_app sem definir contexto não retorna registros
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
    `);
    const resProdutos = await db.query(`SELECT id FROM produtos;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resProdutos.rows.length, 0, 'Reutilização da conexão sem contexto não pode herdar acesso à Empresa A');
  });
});
