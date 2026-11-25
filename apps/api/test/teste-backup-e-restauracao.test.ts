import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { gerarBackupBanco } from '../../../database/backup/backup-banco.js';
import { restaurarBackupBanco } from '../../../database/backup/restaurar-banco.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('FarmaPro — Ação 01: Testes de Validação da Rotina de Backup e Restauração', () => {
  let db: PGlite;
  let tempBackupDir: string;

  const empresaId = '11111111-1111-4111-a111-111111111111';
  const filialId = '11111111-aaaa-4111-a111-aaaaaaaaaaaa';
  const usuarioId = 'aaaaaaaa-1111-4000-8000-000000000001';
  const produtoId = '33333333-1111-4000-8000-000000000001';
  const preVendaId = '44444444-1111-4000-8000-000000000001';

  before(async () => {
    // 1. Cria diretório temporário para os arquivos de backup do teste
    tempBackupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'farmapro-backup-test-'));

    // 2. Inicializa instância PostgreSQL embarcada PGlite
    db = new PGlite();

    // 3. Executa as 15 migrações oficiais
    const migrationsDir = path.resolve(__dirname, '../../../database/migrations');
    const arquivos = fs
      .readdirSync(migrationsDir)
      .filter(f => f.endsWith('.sql'))
      .sort();

    for (const arq of arquivos) {
      const sql = fs.readFileSync(path.join(migrationsDir, arq), 'utf-8');
      await db.exec(sql);
    }

    // 4. Insere massa de dados de teste (Empresa, Filial, Usuário, Produto, Pré-Venda)
    await db.exec(`
      INSERT INTO empresas (id, razao_social, nome_fantasia, cnpj, email_contato, telefone_contato)
      VALUES ('${empresaId}', 'Farmácia Backup Segura Ltda', 'Farma Backup', '11222333000199', 'contato@backup.demo', '1199998888');

      INSERT INTO filiais (id, empresa_id, codigo_filial, nome, cnpj, logradouro, numero, bairro, cidade, uf, cep, telefone, e_matriz)
      VALUES ('${filialId}', '${empresaId}', 'FIL-01', 'Farma Backup - Matriz', '11222333000199', 'Av Teste', '123', 'Centro', 'SP', 'SP', '01001000', '1199998888', true);

      INSERT INTO cargos (id, empresa_id, nome, nivel_acesso, descricao)
      VALUES ('bbbbbbbb-1111-4000-8000-000000000001', '${empresaId}', 'Farmacêutico RT', 'FARMACEUTICO', 'Responsável Técnico');

      INSERT INTO usuarios (id, nome, email, cpf, hash_senha, status)
      VALUES ('${usuarioId}', 'Dr. Carlos Auditor', 'carlos@backup.demo', '11122233344', 'argon2id$mock', 'ATIVO');

      INSERT INTO usuarios_empresas (empresa_id, usuario_id, papel_empresa, matricula, senha_operacional_hash, status)
      VALUES ('${empresaId}', '${usuarioId}', 'ADMINISTRADOR', '01', '$argon2id$v=19$m=65536,t=3,p=4$mock$mock', 'ATIVO');

      INSERT INTO usuarios_filiais (empresa_id, filial_id, usuario_id, cargo_id, e_filial_padrao)
      VALUES ('${empresaId}', '${filialId}', '${usuarioId}', 'bbbbbbbb-1111-4000-8000-000000000001', true);

      INSERT INTO produtos (id, empresa_id, nome_comercial, fabricante, apresentacao, tipo_produto)
      VALUES ('${produtoId}', '${empresaId}', 'Amoxicilina 500mg', 'EMS S/A', '21 Cápsulas', 'MEDICAMENTO_GENERICO');

      INSERT INTO produtos_codigos_barras (id, empresa_id, produto_id, codigo_barras, e_principal)
      VALUES ('55555555-1111-4000-8000-000000000001', '${empresaId}', '${produtoId}', '7891111222233', true);

      INSERT INTO pre_vendas (id, empresa_id, filial_id, codigo_comanda, atendente_id, identificacao_balcao, subtotal_centavos, total_centavos, status)
      VALUES ('${preVendaId}', '${empresaId}', '${filialId}', 'PV-TESTE-01', '${usuarioId}', 'BALCAO-01', 2500, 2500, 'PENDENTE');
    `);
  });

  after(() => {
    if (fs.existsSync(tempBackupDir)) {
      fs.rmSync(tempBackupDir, { recursive: true, force: true });
    }
  });

  it('1. Deve gerar arquivo de backup SQL e JSON com integridade dos dados', async () => {
    // Pool adapter para conectar a rotina de backup ao PGlite
    const poolAdapter = {
      connect: async () => ({
        query: async (sql: string, params?: any[]) => {
          const res = await db.query(sql, params);
          return { rows: res.rows };
        },
        release: () => {},
      }),
    };

    const resultado = await gerarBackupBanco(poolAdapter, tempBackupDir);

    assert.strictEqual(resultado.sucesso, true);
    assert.ok(fs.existsSync(resultado.arquivoSql), 'Arquivo SQL deve existir');
    assert.ok(fs.existsSync(resultado.arquivoJson), 'Arquivo JSON deve existir');
    assert.ok(resultado.totalLinhas >= 8, 'Deve conter pelo menos 8 linhas registradas');
    assert.strictEqual(resultado.tabelas['empresas'], 1);
    assert.strictEqual(resultado.tabelas['filiais'], 1);
    assert.strictEqual(resultado.tabelas['usuarios'], 1);
    assert.strictEqual(resultado.tabelas['produtos'], 1);
    assert.strictEqual(resultado.tabelas['pre_vendas'], 1);

    const conteudoSql = fs.readFileSync(resultado.arquivoSql, 'utf-8');
    assert.ok(conteudoSql.includes('Farmácia Backup Segura Ltda'));
    assert.ok(conteudoSql.includes('Amoxicilina 500mg'));
    assert.ok(conteudoSql.includes('PV-TESTE-01'));
  });

  it('2. Deve simular perda de dados e restaurar o banco com 100% de precisão via SQL', async () => {
    // 1. Gera backup oficial
    const poolAdapter = {
      connect: async () => ({
        query: async (sql: string, params?: any[]) => {
          const res = await db.query(sql, params);
          return { rows: res.rows };
        },
        release: () => {},
      }),
    };
    const backup = await gerarBackupBanco(poolAdapter, tempBackupDir);

    // 2. Simula perda catastrófica (limpeza das tabelas)
    await db.exec(`
      DELETE FROM pre_vendas WHERE id = '${preVendaId}';
      DELETE FROM produtos_codigos_barras WHERE produto_id = '${produtoId}';
      DELETE FROM produtos WHERE id = '${produtoId}';
      DELETE FROM usuarios_filiais WHERE usuario_id = '${usuarioId}';
      DELETE FROM usuarios_empresas WHERE usuario_id = '${usuarioId}';
      DELETE FROM usuarios WHERE id = '${usuarioId}';
      DELETE FROM cargos WHERE id = 'bbbbbbbb-1111-4000-8000-000000000001';
      DELETE FROM filiais WHERE id = '${filialId}';
      DELETE FROM empresas WHERE id = '${empresaId}';
    `);

    // 3. Confirma que os dados foram apagados
    const resVazia = await db.query(`SELECT count(*)::int as qtd FROM empresas;`);
    assert.strictEqual(resVazia.rows[0]?.qtd, 0, 'Empresas deve estar vazia após deleção');

    // 4. Executa a restauração através do arquivo SQL gerado
    const poolRestauracao = {
      connect: async () => ({
        query: async (sql: string) => {
          await db.exec(sql);
          return { rows: [] };
        },
        release: () => {},
      }),
    };

    const resRestauracao = await restaurarBackupBanco(backup.arquivoSql, poolRestauracao);
    assert.strictEqual(resRestauracao.sucesso, true);

    // 5. Valida que os dados foram restaurados perfeitamente
    const resEmpresa = await db.query(`SELECT * FROM empresas WHERE id = '${empresaId}';`);
    assert.strictEqual(resEmpresa.rows.length, 1);
    assert.strictEqual(resEmpresa.rows[0]?.razao_social, 'Farmácia Backup Segura Ltda');

    const resFilial = await db.query(`SELECT * FROM filiais WHERE id = '${filialId}';`);
    assert.strictEqual(resFilial.rows.length, 1);
    assert.strictEqual(resFilial.rows[0]?.nome, 'Farma Backup - Matriz');

    const resUsuario = await db.query(`SELECT * FROM usuarios WHERE id = '${usuarioId}';`);
    assert.strictEqual(resUsuario.rows.length, 1);
    assert.strictEqual(resUsuario.rows[0]?.nome, 'Dr. Carlos Auditor');

    const resProd = await db.query(`SELECT * FROM produtos WHERE id = '${produtoId}';`);
    assert.strictEqual(resProd.rows.length, 1);
    assert.strictEqual(resProd.rows[0]?.nome_comercial, 'Amoxicilina 500mg');
    assert.strictEqual(resProd.rows[0]?.fabricante, 'EMS S/A');

    const resPV = await db.query(`SELECT * FROM pre_vendas WHERE id = '${preVendaId}';`);
    assert.strictEqual(resPV.rows.length, 1);
    assert.strictEqual(resPV.rows[0]?.codigo_comanda, 'PV-TESTE-01');
  });

  it('3. Deve restaurar backup a partir de snapshot JSON mantendo integridade', async () => {
    // 1. Gera backup
    const poolAdapter = {
      connect: async () => ({
        query: async (sql: string, params?: any[]) => {
          const res = await db.query(sql, params);
          return { rows: res.rows };
        },
        release: () => {},
      }),
    };
    const backup = await gerarBackupBanco(poolAdapter, tempBackupDir);

    // 2. Limpa pré-venda e produto
    await db.exec(`
      DELETE FROM pre_vendas WHERE id = '${preVendaId}';
      DELETE FROM produtos_codigos_barras WHERE produto_id = '${produtoId}';
      DELETE FROM produtos WHERE id = '${produtoId}';
    `);

    // 3. Restaura via JSON
    const poolRestauracaoJson = {
      connect: async () => ({
        query: async (sql: string) => {
          await db.exec(sql);
          return { rows: [] };
        },
        release: () => {},
      }),
    };

    const resRest = await restaurarBackupBanco(backup.arquivoJson, poolRestauracaoJson);
    assert.strictEqual(resRest.sucesso, true);

    // 4. Confirma recuperação dos registros
    const checkProd = await db.query(`SELECT * FROM produtos WHERE id = '${produtoId}';`);
    assert.strictEqual(checkProd.rows.length, 1);
    assert.strictEqual(checkProd.rows[0]?.nome_comercial, 'Amoxicilina 500mg');

    const checkPV = await db.query(`SELECT * FROM pre_vendas WHERE id = '${preVendaId}';`);
    assert.strictEqual(checkPV.rows.length, 1);
    assert.strictEqual(checkPV.rows[0]?.codigo_comanda, 'PV-TESTE-01');
  });
});
