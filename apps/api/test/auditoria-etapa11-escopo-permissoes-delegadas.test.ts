import { describe, it, before, after, afterEach } from 'node:test';
import assert from 'node:assert';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PermissoesService } from '../src/services/permissoes.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('FarmaPro — Etapa 11: Auditoria do Escopo de Permissões Delegadas e Autorização Corporativa (10 Cenários Obrigatórios)', () => {
  let db: PGlite;

  // UUIDs da Empresa e Filiais
  const empA = '11111111-1111-4111-a111-111111111111';
  const filA1 = '11111111-aaaa-4111-a111-aaaaaaaaaaaa';
  const filA2 = '11111111-bbbb-4111-a111-bbbbbbbbbbbb';

  // Usuários com diferentes perfis e escopos
  const userFarmaceutico = '11111111-0001-4111-a111-000000000001';
  const userAtendente = '11111111-0002-4111-a111-000000000002';
  const userCaixa = '11111111-0003-4111-a111-000000000003';
  const userGerenteLocal = '11111111-0004-4111-a111-000000000004';
  const userGerenteRegional = '11111111-0005-4111-a111-000000000005';
  const userAdminCorp = '11111111-0006-4111-a111-000000000006';

  // Cargos
  const cargoAtendenteId = 'ca000001-1111-4000-8000-000000000001';
  const cargoCaixaId = 'ca000002-1111-4000-8000-000000000002';
  const cargoFarmaceuticoId = 'ca000003-1111-4000-8000-000000000003';
  const cargoGerenteLocalId = 'ca000004-1111-4000-8000-000000000004';
  const cargoGerenteRegionalId = 'ca000005-1111-4000-8000-000000000005';
  const cargoAdminCorpId = 'ca000006-1111-4000-8000-000000000006';

  // IDs dos Vínculos de Filial (usuarios_filiais)
  const ufFarmaceuticoA1 = 'ea000001-1111-4000-8000-000000000001';
  const ufAtendenteA1 = 'ea000002-1111-4000-8000-000000000002';
  const ufCaixaA1 = 'ea000003-1111-4000-8000-000000000003';
  const ufGerenteLocalA1 = 'ea000004-1111-4000-8000-000000000004';
  const ufGerenteRegionalA1 = 'ea000005-1111-4000-8000-000000000005';
  const ufGerenteRegionalA2 = 'ea000005-2222-4000-8000-000000000005';
  const ufAdminCorpA1 = 'ea000006-1111-4000-8000-000000000006';

  // Registros de teste nas duas filiais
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
      VALUES ('${empA}', 'DrogaMais Brasil SA', 'DrogaMais', '11111111000111', 'contato@drogamais.com', '11999990001');

      -- Filiais A1 e A2
      INSERT INTO filiais (id, empresa_id, codigo_filial, nome, cnpj, logradouro, numero, bairro, cidade, uf, cep, telefone, e_matriz)
      VALUES 
        ('${filA1}', '${empA}', 'FIL-01', 'DrogaMais Centro', '11111111000111', 'Rua Direita', '100', 'Centro', 'SP', 'SP', '01001000', '11999990001', TRUE),
        ('${filA2}', '${empA}', 'FIL-02', 'DrogaMais Jardins', '11111111000222', 'Av Paulista', '200', 'Jardins', 'SP', 'SP', '01401000', '11999990002', FALSE);

      -- Cargos
      INSERT INTO cargos (id, empresa_id, nome, nivel_acesso, nivel_hierarquico, status)
      VALUES 
        ('${cargoAtendenteId}', '${empA}', 'Atendente Balcão', 'ATENDENTE', 5, 'ATIVO'),
        ('${cargoCaixaId}', '${empA}', 'Operador de Caixa', 'OPERADOR_CAIXA', 4, 'ATIVO'),
        ('${cargoFarmaceuticoId}', '${empA}', 'Farmacêutico RT', 'FARMACEUTICO', 3, 'ATIVO'),
        ('${cargoGerenteLocalId}', '${empA}', 'Gerente de Filial', 'GERENTE', 3, 'ATIVO'),
        ('${cargoGerenteRegionalId}', '${empA}', 'Gerente Regional', 'GERENTE', 2, 'ATIVO'),
        ('${cargoAdminCorpId}', '${empA}', 'Administrador Geral', 'ADMIN', 1, 'ATIVO');

      -- Permissões base dos cargos
      INSERT INTO cargos_permissoes (cargo_id, permissao_id)
      VALUES 
        ('${cargoAtendenteId}', 'pdv:vender'),
        ('${cargoCaixaId}', 'pdv:acesso'),
        ('${cargoCaixaId}', 'pdv:fechar_caixa'),
        ('${cargoFarmaceuticoId}', 'pdv:vender'),
        ('${cargoFarmaceuticoId}', 'estoque:visualizar'),
        ('${cargoGerenteLocalId}', 'pdv:vender'),
        ('${cargoGerenteLocalId}', 'pdv:fechar_caixa'),
        ('${cargoGerenteLocalId}', 'estoque:visualizar'),
        ('${cargoGerenteRegionalId}', 'filiais:gerenciar'),
        ('${cargoAdminCorpId}', 'configuracoes:gerenciar');

      -- Usuários
      INSERT INTO usuarios (id, nome, email, cpf, hash_senha)
      VALUES 
        ('${userFarmaceutico}', 'Dra. Fernanda Farmacêutica', 'fernanda@drogamais.com', '11111111101', 'hash123'),
        ('${userAtendente}', 'Atendente Carlos', 'carlos@drogamais.com', '11111111102', 'hash123'),
        ('${userCaixa}', 'Operadora Maria', 'maria@drogamais.com', '11111111103', 'hash123'),
        ('${userGerenteLocal}', 'Gerente Lucas', 'lucas@drogamais.com', '11111111104', 'hash123'),
        ('${userGerenteRegional}', 'Regional Roberto', 'roberto@drogamais.com', '11111111105', 'hash123'),
        ('${userAdminCorp}', 'Admin Alice', 'alice@drogamais.com', '11111111106', 'hash123');

      -- Vínculos de Empresa
      INSERT INTO usuarios_empresas (usuario_id, empresa_id, papel_empresa, status)
      VALUES 
        ('${userFarmaceutico}', '${empA}', 'COLABORADOR', 'ATIVO'),
        ('${userAtendente}', '${empA}', 'COLABORADOR', 'ATIVO'),
        ('${userCaixa}', '${empA}', 'COLABORADOR', 'ATIVO'),
        ('${userGerenteLocal}', '${empA}', 'COLABORADOR', 'ATIVO'),
        ('${userGerenteRegional}', '${empA}', 'COLABORADOR', 'ATIVO'),
        ('${userAdminCorp}', '${empA}', 'ADMINISTRADOR', 'ATIVO');

      -- Vínculos de Filial
      -- Fernanda, Carlos, Maria, Lucas vinculados EXCLUSIVAMENTE à Filial A1
      INSERT INTO usuarios_filiais (id, usuario_id, empresa_id, filial_id, cargo_id, status)
      VALUES 
        ('${ufFarmaceuticoA1}', '${userFarmaceutico}', '${empA}', '${filA1}', '${cargoFarmaceuticoId}', 'ATIVO'),
        ('${ufAtendenteA1}', '${userAtendente}', '${empA}', '${filA1}', '${cargoAtendenteId}', 'ATIVO'),
        ('${ufCaixaA1}', '${userCaixa}', '${empA}', '${filA1}', '${cargoCaixaId}', 'ATIVO'),
        ('${ufGerenteLocalA1}', '${userGerenteLocal}', '${empA}', '${filA1}', '${cargoGerenteLocalId}', 'ATIVO'),
        ('${ufGerenteRegionalA1}', '${userGerenteRegional}', '${empA}', '${filA1}', '${cargoGerenteRegionalId}', 'ATIVO'),
        ('${ufGerenteRegionalA2}', '${userGerenteRegional}', '${empA}', '${filA2}', '${cargoGerenteRegionalId}', 'ATIVO'),
        ('${ufAdminCorpA1}', '${userAdminCorp}', '${empA}', '${filA1}', '${cargoAdminCorpId}', 'ATIVO');

      -- CONCESSÕES LOCAIS DE PERMISSÃO EM FILIAL A1
      -- Fernanda recebe 'filiais:gerenciar' e 'estoque:ajuste_manual' localmente na Filial A1
      INSERT INTO usuarios_filiais_permissoes (usuario_filial_id, permissao_id, concedida, motivo_concessao)
      VALUES 
        ('${ufFarmaceuticoA1}', 'filiais:gerenciar', TRUE, 'Gerência operacional local na Filial A1'),
        ('${ufFarmaceuticoA1}', 'estoque:ajuste_manual', TRUE, 'Ajuste de inventário local na Filial A1'),
        ('${ufAtendenteA1}', 'pdv:aplicar_desconto', TRUE, 'Concessão especial de desconto no balcão da Filial A1'),
        ('${ufCaixaA1}', 'pdv:sangria', TRUE, 'Autorização de sangria de caixa na Filial A1'),
        ('${ufGerenteLocalA1}', 'filiais:gerenciar', TRUE, 'Gerência delegada na Filial A1');

      -- Terminais de PDV autorizados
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

  afterEach(async () => {
    await db.exec('ROLLBACK;').catch(() => {});
  });

  it('1. Farmacêutico com permissão local na Filial A não acessa Filial B', async () => {
    // Dra. Fernanda possui a permissão 'filiais:gerenciar' concedida EXCLUSIVAMENTE na Filial A1
    // Comprovação 1: usuario_possui_acesso_corporativo() deve retornar FALSE
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userFarmaceutico}', true);
    `);
    const checkCorp = await db.query<{ possui: boolean }>(`SELECT usuario_possui_acesso_corporativo() as possui;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(checkCorp.rows[0].possui, false, 'Permissão local em Filial A1 NÃO deve conceder acesso corporativo global');

    // Comprovação 2: Tentativa de acessar vendas da Filial A2 deve retornar ZERO registros
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA2}', true);
      SELECT set_config('app.current_usuario_id', '${userFarmaceutico}', true);
    `);
    const vendasA2 = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(vendasA2.rows.length, 0, 'Farmacêutico com permissão local na Filial A1 não pode acessar a Filial A2');

    // Comprovação 3: Na Filial A1 (seu escopo legítimo), acessa normalmente
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA1}', true);
      SELECT set_config('app.current_usuario_id', '${userFarmaceutico}', true);
    `);
    const vendasA1 = await db.query<{ id: string; filial_id: string }>(`SELECT id, filial_id FROM vendas;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(vendasA1.rows.length, 1);
    assert.strictEqual(vendasA1.rows[0].filial_id, filA1);
  });

  it('2. Atendente com permissão local não recebe acesso corporativo', async () => {
    // Carlos recebeu 'pdv:desconto_acima_limite' localmente na Filial A1
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userAtendente}', true);
    `);
    const checkCorp = await db.query<{ possui: boolean }>(`SELECT usuario_possui_acesso_corporativo() as possui;`);
    // Tentativa de consulta corporativa sem filial
    const vendas = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(checkCorp.rows[0].possui, false, 'Atendente com permissão local nunca recebe acesso corporativo');
    assert.strictEqual(vendas.rows.length, 0, 'Contexto nulo sem acesso corporativo resulta em negação total');
  });

  it('3. Operador de caixa com permissão local não acessa outras filiais', async () => {
    // Maria recebeu 'caixa:sangria' na Filial A1
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA2}', true);
      SELECT set_config('app.current_usuario_id', '${userCaixa}', true);
    `);
    const caixas = await db.query<{ id: string }>(`SELECT id FROM caixas_sessoes;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(caixas.rows.length, 0, 'Operador de caixa da Filial A1 não tem acesso a caixas da Filial A2');
  });

  it('4. Gerente local nível 3 continua restrito à filial autorizada', async () => {
    // Lucas é Gerente Local (nivel_hierarquico = 3) com permissão 'filiais:gerenciar' na Filial A1
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userGerenteLocal}', true);
    `);
    const checkCorp = await db.query<{ possui: boolean }>(`SELECT usuario_possui_acesso_corporativo() as possui;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(checkCorp.rows[0].possui, false, 'Gerente nível 3 com permissão local não recebe acesso corporativo');

    // Tentando Filial A2: bloqueado
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA2}', true);
      SELECT set_config('app.current_usuario_id', '${userGerenteLocal}', true);
    `);
    const resA2 = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(resA2.rows.length, 0, 'Gerente de loja local não acessa filiais vizinhas');
  });

  it('5. Gerente regional autorizado acessa as filiais previstas', async () => {
    // Roberto possui cargo GERENTE executivo com nivel_hierarquico = 2 e permissão de cargo 'filiais:gerenciar'
    // Comprovação na Filial A1
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA1}', true);
      SELECT set_config('app.current_usuario_id', '${userGerenteRegional}', true);
    `);
    const resA1 = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);
    assert.strictEqual(resA1.rows.length, 1);

    // Comprovação na Filial A2
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA2}', true);
      SELECT set_config('app.current_usuario_id', '${userGerenteRegional}', true);
    `);
    const resA2 = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    await db.exec(`COMMIT;`);
    assert.strictEqual(resA2.rows.length, 1);
  });

  it('6. Administrador corporativo acessa as filiais da empresa', async () => {
    // Alice possui papel_empresa = 'ADMINISTRADOR'
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userAdminCorp}', true);
      -- Contexto multi-filial corporativo (filial_id NULL)
    `);
    const todasVendas = await db.query<{ id: string; filial_id: string }>(`SELECT id, filial_id FROM vendas ORDER BY filial_id;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(todasVendas.rows.length, 2, 'Admin corporativo deve enxergar vendas de todas as filiais da empresa');
    assert.strictEqual(todasVendas.rows[0].filial_id, filA1);
    assert.strictEqual(todasVendas.rows[1].filial_id, filA2);
  });

  it('7. Revogação de permissão elimina imediatamente o acesso correspondente', async () => {
    // Validação 1: Via função SQL usuario_possui_permissao_local
    // Carlos (Atendente) possui por cargo a permissão 'pdv:vender'
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA1}', true);
      SELECT set_config('app.current_usuario_id', '${userAtendente}', true);
    `);
    const permAntes = await db.query<{ possui: boolean }>(`SELECT usuario_possui_permissao_local('${filA1}', 'pdv:vender') as possui;`);
    await db.exec(`COMMIT;`);
    assert.strictEqual(permAntes.rows[0].possui, true, 'Atendente inicialmente possui pdv:vender herdado do cargo');

    // Revoga explicitamente na filial A1
    await db.exec(`
      INSERT INTO usuarios_filiais_permissoes (usuario_filial_id, permissao_id, concedida, motivo_concessao)
      VALUES ('${ufAtendenteA1}', 'pdv:vender', FALSE, 'Suspensão temporária de vendas');
    `);

    // Consulta novamente: deve retornar FALSE imediatamente
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_filial_id', '${filA1}', true);
      SELECT set_config('app.current_usuario_id', '${userAtendente}', true);
    `);
    const permDepois = await db.query<{ possui: boolean }>(`SELECT usuario_possui_permissao_local('${filA1}', 'pdv:vender') as possui;`);
    await db.exec(`COMMIT;`);
    assert.strictEqual(permDepois.rows[0].possui, false, 'Revogação local elimina imediatamente a permissão do usuário');

    // Validação 2: Via serviço PermissoesService (aplicação TypeScript)
    const mockClient = {
      query: async (queryText: string, values?: any[]) => {
        return db.query(queryText, values);
      }
    };
    const permissoesEfetivas = await PermissoesService.calcularPermissoesEfetivas(mockClient as any, {
      usuarioId: userAtendente,
      filialId: filA1,
      empresaId: empA,
    });
    assert.ok(permissoesEfetivas, 'Permissões devem ser calculadas');
    assert.strictEqual(permissoesEfetivas.permissoesEfetivas.includes('pdv:vender'), false, 'Permissão revogada não pode constar nas efetivas');
    assert.ok(permissoesEfetivas.permissoesRevogadasExcecao.includes('pdv:vender'), 'pdv:vender deve constar em permissoesRevogadasExcecao');
  });

  it('8. Funcionário não consegue conceder permissão corporativa a si próprio', async () => {
    // Carlos (Atendente) tenta auto-conceder 'filiais:gerenciar' sob papel farmapro_app
    let falhouAutoConcessao = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_filial_id', '${filA1}', true);
        SELECT set_config('app.current_usuario_id', '${userAtendente}', true);
        INSERT INTO usuarios_filiais_permissoes (usuario_filial_id, permissao_id, concedida, motivo_concessao)
        VALUES ('${ufAtendenteA1}', 'filiais:gerenciar', TRUE, 'Auto-promocao');
        COMMIT;
      `);
    } catch {
      falhouAutoConcessao = true;
    }
    assert.strictEqual(falhouAutoConcessao, true, 'Atendente não pode conceder permissões a si mesmo (bloqueio RLS WITH CHECK)');
  });

  it('9. Funcionário não consegue modificar o escopo da própria autorização', async () => {
    // Carlos tenta associar seu usuário à Filial A2
    let falhouExpansaoEscopo = false;
    try {
      await db.exec(`
        BEGIN;
        SET LOCAL ROLE farmapro_app;
        SELECT set_config('app.current_empresa_id', '${empA}', true);
        SELECT set_config('app.current_filial_id', '${filA1}', true);
        SELECT set_config('app.current_usuario_id', '${userAtendente}', true);
        INSERT INTO usuarios_filiais (usuario_id, empresa_id, filial_id, cargo_id, status)
        VALUES ('${userAtendente}', '${empA}', '${filA2}', '${cargoAtendenteId}', 'ATIVO');
        COMMIT;
      `);
    } catch {
      falhouExpansaoEscopo = true;
    }
    assert.strictEqual(falhouExpansaoEscopo, true, 'Funcionário comum não pode associar a si próprio uma nova filial');
  });

  it('10. Nenhum acesso é concedido quando o contexto de filial é nulo e não existe autorização corporativa válida', async () => {
    // Fernanda (Farmacêutica) com filial_id NULL no contexto
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE farmapro_app;
      SELECT set_config('app.current_empresa_id', '${empA}', true);
      SELECT set_config('app.current_usuario_id', '${userFarmaceutico}', true);
      -- Sem app.current_filial_id configurado (NULL)
    `);

    const vendas = await db.query<{ id: string }>(`SELECT id FROM vendas;`);
    const caixas = await db.query<{ id: string }>(`SELECT id FROM caixas_sessoes;`);
    await db.exec(`COMMIT;`);

    assert.strictEqual(vendas.rows.length, 0, 'Contexto nulo sem acesso corporativo deve resultar em 0 vendas retornadas');
    assert.strictEqual(caixas.rows.length, 0, 'Contexto nulo sem acesso corporativo deve resultar em 0 caixas retornados');
  });
});
