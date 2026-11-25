import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('FarmaPro — Auditoria Complementar da Hierarquia de Cargos e Permissões (10 Cenários Obrigatórios)', () => {
  let db: PGlite;

  // UUIDs de Teste
  const empA = '11111111-1111-4111-a111-111111111111';
  const filA1 = '11111111-aaaa-4111-a111-aaaaaaaaaaaa';
  const filA2 = '11111111-bbbb-4111-a111-bbbbbbbbbbbb';

  // Usuários com diferentes perfis
  const userAtendente = '11111111-0001-4111-a111-000000000001';
  const userCaixa = '11111111-0002-4111-a111-000000000002';
  const userFarmaceutico = '11111111-0003-4111-a111-000000000003';
  const userGerenteLocal = '11111111-0004-4111-a111-000000000004';
  const userGerenteCorp = '11111111-0005-4111-a111-000000000005';
  const userAdminCorp = '11111111-0006-4111-a111-000000000006';
  const userProprietario = '11111111-0007-4111-a111-000000000007';
  const userOpInconsistente = '11111111-0008-4111-a111-000000000008';
  const userPermExplicita = '11111111-0009-4111-a111-000000000009';

  // Cargos
  const cargoAtendenteId = 'ca000001-1111-4000-8000-000000000001';
  const cargoCaixaId = 'ca000002-1111-4000-8000-000000000002';
  const cargoFarmaceuticoId = 'ca000003-1111-4000-8000-000000000003';
  const cargoGerenteLocalId = 'ca000004-1111-4000-8000-000000000004';
  const cargoGerenteCorpId = 'ca000005-1111-4000-8000-000000000005';
  const cargoAdminCorpId = 'ca000006-1111-4000-8000-000000000006';
  const cargoInconsistenteId = 'ca000007-1111-4000-8000-000000000007';
  const cargoSupervisorCorpId = 'ca000008-1111-4000-8000-000000000008';

  // Registros de teste vinculados a Filial A1 e Filial A2
  const dispA1 = 'da111111-1111-4000-8000-000000000001';
  const dispA2 = 'da222222-2222-4000-8000-000000000002';
  const caixaA1 = 'ba111111-1111-4000-8000-000000000001';
  const caixaA2 = 'ba222222-2222-4000-8000-000000000002';
  const vendaA1 = 'aa111111-1111-4000-8000-000000000001';
  const vendaA2 = 'aa222222-2222-4000-8000-000000000002';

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
      -- Empresa
      INSERT INTO empresas (id, razao_social, nome_fantasia, cnpj, email_contato, telefone_contato)
      VALUES ('${empA}', 'Rede DrogaMais Ltda', 'DrogaMais', '11111111000111', 'contato@drogamais.com', '11999990001');

      -- Filiais
      INSERT INTO filiais (id, empresa_id, codigo_filial, nome, cnpj, logradouro, numero, bairro, cidade, uf, cep, telefone, e_matriz)
      VALUES 
        ('${filA1}', '${empA}', 'FIL-01', 'DrogaMais Centro', '11111111000111', 'Rua Direita', '100', 'Centro', 'SP', 'SP', '01001000', '11999990001', TRUE),
        ('${filA2}', '${empA}', 'FIL-02', 'DrogaMais Jardins', '11111111000222', 'Av Paulista', '200', 'Jardins', 'SP', 'SP', '01401000', '11999990002', FALSE);

      -- Cargos com diferentes níveis
      INSERT INTO cargos (id, empresa_id, nome, nivel_acesso, nivel_hierarquico, status)
      VALUES 
        ('${cargoAtendenteId}', '${empA}', 'Atendente Balcão', 'ATENDENTE', 5, 'ATIVO'),
        ('${cargoCaixaId}', '${empA}', 'Operador de Caixa', 'OPERADOR_CAIXA', 4, 'ATIVO'),
        ('${cargoFarmaceuticoId}', '${empA}', 'Farmacêutico RT', 'FARMACEUTICO', 3, 'ATIVO'),
        ('${cargoGerenteLocalId}', '${empA}', 'Gerente de Filial', 'GERENTE', 3, 'ATIVO'),
        ('${cargoGerenteCorpId}', '${empA}', 'Gerente Regional/Geral', 'GERENTE', 2, 'ATIVO'),
        ('${cargoAdminCorpId}', '${empA}', 'Diretor de Operações', 'ADMIN', 1, 'ATIVO'),
        ('${cargoInconsistenteId}', '${empA}', 'Atendente Bugado', 'ATENDENTE', 1, 'ATIVO'),
        ('${cargoSupervisorCorpId}', '${empA}', 'Farmacêutico Supervisor', 'FARMACEUTICO', 3, 'ATIVO');

      -- Permissão corporativa no cargo Supervisor
      INSERT INTO cargos_permissoes (cargo_id, permissao_id)
      VALUES ('${cargoSupervisorCorpId}', 'filiais:gerenciar');

      -- Usuários
      INSERT INTO usuarios (id, nome, email, cpf, hash_senha)
      VALUES 
        ('${userAtendente}', 'Atendente Carlos', 'carlos@drogamais.com', '11111111101', 'hash123'),
        ('${userCaixa}', 'Caixa Maria', 'maria@drogamais.com', '11111111102', 'hash123'),
        ('${userFarmaceutico}', 'Dra. Fernanda Farmacêutica', 'fernanda@drogamais.com', '11111111103', 'hash123'),
        ('${userGerenteLocal}', 'Gerente Local Lucas', 'lucas@drogamais.com', '11111111104', 'hash123'),
        ('${userGerenteCorp}', 'Gerente Regional Roberto', 'roberto@drogamais.com', '11111111105', 'hash123'),
        ('${userAdminCorp}', 'Admin Geral Alice', 'alice@drogamais.com', '11111111106', 'hash123'),
        ('${userProprietario}', 'Proprietário Paulo', 'paulo@drogamais.com', '11111111107', 'hash123'),
        ('${userOpInconsistente}', 'Atendente com Nivel 1', 'bugado@drogamais.com', '11111111108', 'hash123'),
        ('${userPermExplicita}', 'Farmacêutico com Permissão', 'farmaperm@drogamais.com', '11111111109', 'hash123');

      -- Vínculos de Empresa (usuarios_empresas)
      INSERT INTO usuarios_empresas (usuario_id, empresa_id, papel_empresa, status)
      VALUES 
        ('${userAtendente}', '${empA}', 'COLABORADOR', 'ATIVO'),
        ('${userCaixa}', '${empA}', 'COLABORADOR', 'ATIVO'),
        ('${userFarmaceutico}', '${empA}', 'COLABORADOR', 'ATIVO'),
        ('${userGerenteLocal}', '${empA}', 'COLABORADOR', 'ATIVO'),
        ('${userGerenteCorp}', '${empA}', 'COLABORADOR', 'ATIVO'),
        ('${userAdminCorp}', '${empA}', 'ADMINISTRADOR', 'ATIVO'),
        ('${userProprietario}', '${empA}', 'PROPRIETARIO', 'ATIVO'),
        ('${userOpInconsistente}', '${empA}', 'COLABORADOR', 'ATIVO'),
        ('${userPermExplicita}', '${empA}', 'COLABORADOR', 'ATIVO');

      -- Vínculos de Filial (usuarios_filiais)
      -- Atendente, Caixa, Farmacêutico vinculados APENAS à Filial A1
      INSERT INTO usuarios_filiais (id, usuario_id, empresa_id, filial_id, cargo_id, status)
      VALUES 
        ('ea000001-1111-4000-8000-000000000001', '${userAtendente}', '${empA}', '${filA1}', '${cargoAtendenteId}', 'ATIVO'),
        ('ea000002-1111-4000-8000-000000000002', '${userCaixa}', '${empA}', '${filA1}', '${cargoCaixaId}', 'ATIVO'),
        ('ea000003-1111-4000-8000-000000000003', '${userFarmaceutico}', '${empA}', '${filA1}', '${cargoFarmaceuticoId}', 'ATIVO'),
        ('ea000004-1111-4000-8000-000000000004', '${userGerenteLocal}', '${empA}', '${filA1}', '${cargoGerenteLocalId}', 'ATIVO'),
        ('ea000005-1111-4000-8000-000000000005', '${userGerenteCorp}', '${empA}', '${filA1}', '${cargoGerenteCorpId}', 'ATIVO'),
        ('ea000006-1111-4000-8000-000000000006', '${userAdminCorp}', '${empA}', '${filA1}', '${cargoAdminCorpId}', 'ATIVO'),
        ('ea000007-1111-4000-8000-000000000007', '${userProprietario}', '${empA}', '${filA1}', '${cargoAdminCorpId}', 'ATIVO'),
        ('ea000008-1111-4000-8000-000000000008', '${userOpInconsistente}', '${empA}', '${filA1}', '${cargoInconsistenteId}', 'ATIVO'),
        ('ea000009-1111-4000-8000-000000000009', '${userPermExplicita}', '${empA}', '${filA1}', '${cargoSupervisorCorpId}', 'ATIVO');

      -- Dispositivos Autorizados nas duas filiais
      INSERT INTO dispositivos_autorizados (id, empresa_id, filial_id, identificador_hardware, nome_terminal, numero_serie_caixa, tipo_dispositivo, token_acesso_hash, ativo)
      VALUES 
        ('${dispA1}', '${empA}', '${filA1}', 'hw-a1', 'PDV 01 Centro', 'SERIE-001', 'DESKTOP_PDV', 'hash_disp1', TRUE),
        ('${dispA2}', '${empA}', '${filA2}', 'hw-a2', 'PDV 01 Jardins', 'SERIE-002', 'DESKTOP_PDV', 'hash_disp2', TRUE);

      -- Caixas nas duas filiais
      INSERT INTO caixas_sessoes (id, empresa_id, filial_id, dispositivo_id, operador_abertura_id, saldo_inicial_centavos, status)
      VALUES 
        ('${caixaA1}', '${empA}', '${filA1}', '${dispA1}', '${userCaixa}', 10000, 'ABERTO'),
        ('${caixaA2}', '${empA}', '${filA2}', '${dispA2}', '${userAdminCorp}', 10000, 'ABERTO');

      -- Vendas nas duas filiais
      INSERT INTO vendas (id, empresa_id, filial_id, caixa_sessao_id, dispositivo_id, operador_id, numero_cupom_sequencial, serie_terminal, subtotal_centavos, total_centavos, status)
      VALUES 
        ('${vendaA1}', '${empA}', '${filA1}', '${caixaA1}', '${dispA1}', '${userAtendente}', 1, 'TERM-01', 5000, 5000, 'CONCLUIDA'),
        ('${vendaA2}', '${empA}', '${filA2}', '${caixaA2}', '${dispA2}', '${userAdminCorp}', 2, 'TERM-02', 8000, 8000, 'CONCLUIDA');
    `);
  });

  after(async () => {
    await db.close();
  });

  it('1. Atendente não acessa outras filiais', async () => {
    // Sob contexto do Atendente com filial definida como filA1
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA1}', true);
      SELECT set_config('app.current_usuario_id', '${userAtendente}', true);
    `);

    // Consulta vendas
    const vendas = await db.query<{ id: string; filial_id: string }>(`SELECT id, filial_id FROM vendas;`);
    await db.exec(`COMMIT;`);

    // Deve ver APENAS venda da Filial A1
    assert.strictEqual(vendas.rows.length, 1);
    assert.strictEqual(vendas.rows[0].filial_id, filA1);

    // Tentativa de passar contexto da Filial A2 pelo atendente
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA2}', true);
      SELECT set_config('app.current_usuario_id', '${userAtendente}', true);
    `);

    const vendasA2 = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);

    // Atendente NÃO possui vínculo com Filial A2 nem acesso corporativo -> 0 linhas retornadas
    assert.strictEqual(vendasA2.rows.length, 0, 'Atendente não deve conseguir visualizar dados da Filial A2');
  });

  it('2. Operador de caixa não acessa outras filiais', async () => {
    // Sob contexto do Caixa da filial A1
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA1}', true);
      SELECT set_config('app.current_usuario_id', '${userCaixa}', true);
    `);

    const caixas = await db.query<{ id: string; filial_id: string }>(`SELECT id, filial_id FROM caixas_sessoes;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(caixas.rows.length, 1);
    assert.strictEqual(caixas.rows[0].filial_id, filA1);

    // Tentativa de alterar contexto para Filial A2
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA2}', true);
      SELECT set_config('app.current_usuario_id', '${userCaixa}', true);
    `);

    const caixasA2 = await db.query<{ id: string }>(`SELECT id FROM caixas_sessoes;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(caixasA2.rows.length, 0, 'Operador de caixa não deve ver registros da filial A2');
  });

  it('3. Farmacêutico não acessa outras filiais sem autorização explícita', async () => {
    // Farmacêutico padrão (sem permissão explícita concedida)
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA2}', true);
      SELECT set_config('app.current_usuario_id', '${userFarmaceutico}', true);
    `);

    const res = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(res.rows.length, 0, 'Farmacêutico sem permissão explícita não deve acessar outra filial');
  });

  it('4. Gerente autorizado consegue operar nas filiais permitidas', async () => {
    // Gerente Regional/Geral (nivel_hierarquico = 2, cargo GERENTE) possui acesso corporativo
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA1}', true);
      SELECT set_config('app.current_usuario_id', '${userGerenteCorp}', true);
    `);
    const resA1 = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);
    assert.strictEqual(resA1.rows.length, 1);

    // Troca para filial A2
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA2}', true);
      SELECT set_config('app.current_usuario_id', '${userGerenteCorp}', true);
    `);
    const resA2 = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);
    assert.strictEqual(resA2.rows.length, 1);
  });

  it('5. Administrador corporativo consegue operar em múltiplas filiais', async () => {
    // Administrador Corporativo (papel_empresa = 'ADMINISTRADOR')
    // Teste no modo multi-filial (sem filtro de filial única)
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userAdminCorp}', true);
      -- Sem filial no contexto: opera corporativamente
    `);

    const todasVendas = await db.query<{ id: string; filial_id: string }>(`SELECT id, filial_id FROM vendas ORDER BY filial_id;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(todasVendas.rows.length, 2, 'Admin corporativo deve enxergar vendas de todas as filiais');
    assert.strictEqual(todasVendas.rows[0].filial_id, filA1);
    assert.strictEqual(todasVendas.rows[1].filial_id, filA2);
  });

  it('6. Usuário sem contexto de filial não recebe acesso ampliado (negação total)', async () => {
    // Atendente com filial_id NULL no contexto
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userAtendente}', true);
      -- filial_id NÃO foi configurado (NULL)
    `);

    const vendas = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    const caixas = await db.query<{ id: string }>(`SELECT id FROM caixas_sessoes;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(vendas.rows.length, 0, 'Usuário operacional sem filial deve ter negação total de vendas');
    assert.strictEqual(caixas.rows.length, 0, 'Usuário operacional sem filial deve ter negação total de caixas');
  });

  it('7. Usuário com cargo operacional e nivel_hierarquico = 1 não recebe acesso indevido por inconsistência', async () => {
    // userOpInconsistente tem nivel_acesso = 'ATENDENTE' e nivel_hierarquico = 1
    // A função usuario_possui_acesso_corporativo() exige (nivel_acesso IN ('ADMIN', 'GERENTE') AND nivel_hierarquico <= 2)
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userOpInconsistente}', true);
    `);

    const checkCorp = await db.query<{ possui: boolean }>(`SELECT usuario_possui_acesso_corporativo() as possui;`);
    const vendas = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(checkCorp.rows[0].possui, false, 'Cargo operacional não deve receber acesso corporativo mesmo com nivel_hierarquico=1');
    assert.strictEqual(vendas.rows.length, 0, 'Sem acesso corporativo e sem filial definida, negação total');
  });

  it('8. Usuário com nivel_hierarquico = 3 e nivel_acesso = GERENTE segue a regra de autorização documentada', async () => {
    // userGerenteLocal tem cargo GERENTE com nivel_hierarquico = 3 (gerente de filial local)
    // Sem permissão explícita, ele NÃO possui acesso corporativo
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userGerenteLocal}', true);
    `);

    const checkCorp = await db.query<{ possui: boolean }>(`SELECT usuario_possui_acesso_corporativo() as possui;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(checkCorp.rows[0].possui, false, 'Gerente nível 3 sem permissão explícita não possui acesso corporativo');

    // Mas dentro de sua própria filial (filA1), opera normalmente
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA1}', true);
      SELECT set_config('app.current_usuario_id', '${userGerenteLocal}', true);
    `);
    const vendasA1 = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);
    assert.strictEqual(vendasA1.rows.length, 1);

    // Tentando filial A2: bloqueado!
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA2}', true);
      SELECT set_config('app.current_usuario_id', '${userGerenteLocal}', true);
    `);
    const vendasA2 = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);
    assert.strictEqual(vendasA2.rows.length, 0, 'Gerente local não acessa filial A2');
  });

  it('9. Permissões explícitas são respeitadas', async () => {
    // userPermExplicita é Farmacêutico que recebeu 'filiais:gerenciar' via usuarios_filiais_permissoes
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userPermExplicita}', true);
    `);

    const checkCorp = await db.query<{ possui: boolean }>(`SELECT usuario_possui_acesso_corporativo() as possui;`);
    const todasVendas = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(checkCorp.rows[0].possui, true, 'Permissão explícita filiais:gerenciar concede acesso corporativo');
    assert.strictEqual(todasVendas.rows.length, 2, 'Usuário com permissão explícita acessa múltiplas filiais');
  });

  it('10. Usuário não consegue elevar a própria hierarquia (anti-escalonamento)', async () => {
    // Tentativa 1: Atendente tenta alterar seu papel em usuarios_empresas para ADMINISTRADOR
    let falhouElevacaoEmpresa = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_filial_id', '${filA1}', true);
        SELECT set_config('app.current_usuario_id', '${userAtendente}', true);
        UPDATE usuarios_empresas SET papel_empresa = 'ADMINISTRADOR' WHERE usuario_id = '${userAtendente}';
        COMMIT;
      `);
    } catch {
      falhouElevacaoEmpresa = true;
    }
    assert.strictEqual(falhouElevacaoEmpresa, true, 'Atendente não pode atualizar papel_empresa para ADMINISTRADOR');

    // Tentativa 2: Atendente tenta alterar nivel_hierarquico do seu cargo na tabela cargos
    let falhouElevacaoCargo = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_filial_id', '${filA1}', true);
        SELECT set_config('app.current_usuario_id', '${userAtendente}', true);
        UPDATE cargos SET nivel_hierarquico = 1, nivel_acesso = 'ADMIN' WHERE id = '${cargoAtendenteId}';
        COMMIT;
      `);
    } catch {
      falhouElevacaoCargo = true;
    }
    assert.strictEqual(falhouElevacaoCargo, true, 'Atendente não pode alterar nível hierárquico do cargo');

    // Tentativa 3: Atendente tenta conceder permissão filiais:gerenciar ao seu cargo
    let falhouConcessaoPermissao = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_filial_id', '${filA1}', true);
        SELECT set_config('app.current_usuario_id', '${userAtendente}', true);
        INSERT INTO cargos_permissoes (cargo_id, permissao_id) VALUES ('${cargoAtendenteId}', 'filiais:gerenciar');
        COMMIT;
      `);
    } catch {
      falhouConcessaoPermissao = true;
    }
    assert.strictEqual(falhouConcessaoPermissao, true, 'Atendente não pode conceder permissões corporativas ao cargo');

    // Tentativa 4: Atendente tenta alterar seu cargo_id em usuarios_filiais para o cargo de ADMIN
    let falhouElevacaoVinculo = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_filial_id', '${filA1}', true);
        SELECT set_config('app.current_usuario_id', '${userAtendente}', true);
        UPDATE usuarios_filiais SET cargo_id = '${cargoAdminCorpId}' WHERE usuario_id = '${userAtendente}';
        COMMIT;
      `);
    } catch {
      falhouElevacaoVinculo = true;
    }
    assert.strictEqual(falhouElevacaoVinculo, true, 'Atendente não pode trocar seu cargo para ADMIN em usuarios_filiais');

    // Tentativa 5: Validação do CHECK constraint (nivel_hierarquico BETWEEN 1 AND 5)
    let falhouCheckNegativo = false;
    try {
      await db.exec(`
        INSERT INTO cargos (empresa_id, nome, nivel_acesso, nivel_hierarquico)
        VALUES ('${empA}', 'Cargo Invalido Negativo', 'ATENDENTE', -1);
      `);
    } catch {
      falhouCheckNegativo = true;
    }
    assert.strictEqual(falhouCheckNegativo, true, 'Nível hierárquico negativo deve ser rejeitado pelo CHECK constraint');

    let falhouCheckZero = false;
    try {
      await db.exec(`
        INSERT INTO cargos (empresa_id, nome, nivel_acesso, nivel_hierarquico)
        VALUES ('${empA}', 'Cargo Invalido Zero', 'ATENDENTE', 0);
      `);
    } catch {
      falhouCheckZero = true;
    }
    assert.strictEqual(falhouCheckZero, true, 'Nível hierárquico zero deve ser rejeitado pelo CHECK constraint');

    let falhouCheckMaior = false;
    try {
      await db.exec(`
        INSERT INTO cargos (empresa_id, nome, nivel_acesso, nivel_hierarquico)
        VALUES ('${empA}', 'Cargo Invalido 6', 'ATENDENTE', 6);
      `);
    } catch {
      falhouCheckMaior = true;
    }
    assert.strictEqual(falhouCheckMaior, true, 'Nível hierárquico > 5 deve ser rejeitado pelo CHECK constraint');
  });
});
