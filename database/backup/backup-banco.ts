import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import dotenv from 'dotenv';

// Carrega .env do root e apps/api se existirem
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), 'apps/api/.env') });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ResultadoBackup {
  sucesso: boolean;
  arquivoSql: string;
  arquivoJson: string;
  totalTabelas: number;
  totalLinhas: number;
  tabelas: Record<string, number>;
  timestamp: string;
}

/**
 * Ordem recomendada para dump e restauração respeitando integridade referencial.
 */
export const TABELAS_ORDENADAS_BACKUP = [
  'empresas',
  'filiais',
  'cargos',
  'usuarios',
  'usuarios_empresas',
  'usuarios_filiais',
  'usuarios_filiais_permissoes',
  'autenticacao_sessoes',
  'operadores_pin',
  'produtos',
  'lotes',
  'clientes',
  'caixas',
  'sessoes_caixa',
  'vendas',
  'itens_venda',
  'movimentacoes_caixa',
  'pre_vendas',
  'itens_pre_venda',
  'estoque_movimentacoes',
  'inventarios',
  'itens_inventario',
  'fornecedores',
  'pedidos_compra',
  'itens_pedido_compra',
  'notas_fiscais_recebidas',
  'itens_nfe_recebida',
  'auditoria_logs',
];

/**
 * Escapa valores para literais SQL seguros.
 */
function escaparValorSql(val: any): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') return String(val);
  if (val instanceof Date) return `'${val.toISOString()}'`;
  if (typeof val === 'object') return `'${JSON.stringify(val).replace(/'/g, "''")}'`;
  return `'${String(val).replace(/'/g, "''")}'`;
}

/**
 * Executa o backup estruturado e de dados de todas as tabelas públicas do FarmaPro.
 */
export async function gerarBackupBanco(
  poolOverride?: any,
  diretorioDestino?: string,
): Promise<ResultadoBackup> {
  const connectionString = process.env.DATABASE_URL;
  let pool = poolOverride;
  let deveEncerrarPool = false;

  if (!pool) {
    if (!connectionString) {
      throw new Error(
        'DATABASE_URL não configurada no ambiente. Impossível realizar backup sem conexão com o banco.',
      );
    }
    pool = new pg.Pool({
      connectionString,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
      connectionTimeoutMillis: 10000,
    });
    deveEncerrarPool = true;
  }

  const outDir = diretorioDestino || path.resolve(__dirname, 'dumps');
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const arquivoSql = path.join(outDir, `backup-farmapro-${timestamp}.sql`);
  const arquivoJson = path.join(outDir, `backup-farmapro-${timestamp}.json`);

  const client = await pool.connect();
  const dadosExportados: Record<string, any[]> = {};
  const contagemTabelas: Record<string, number> = {};
  let totalLinhasGerais = 0;

  try {
    // 1. Identificar todas as tabelas existentes no schema public
    const resTabelas = await client.query<{ table_name: string }>(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
        AND table_type = 'BASE TABLE'
        AND table_name NOT LIKE '_farmapro_%'
      ORDER BY table_name;
    `);

    const tabelasExistentes = new Set(resTabelas.rows.map(r => r.table_name));

    // Ordena priorizando a lista referencial, seguida por outras tabelas encontradas
    const tabelasParaBackup = [
      ...TABELAS_ORDENADAS_BACKUP.filter(t => tabelasExistentes.has(t)),
      ...Array.from(tabelasExistentes).filter(t => !TABELAS_ORDENADAS_BACKUP.includes(t)),
    ];

    const linhasSql: string[] = [
      `-- ==============================================================================`,
      `-- FARMAPRO — DUMP COMPLETO DE BACKUP DO BANCO DE DADOS`,
      `-- Data/Hora: ${new Date().toISOString()}`,
      `-- Tabelas exportadas: ${tabelasParaBackup.length}`,
      `-- ==============================================================================`,
      `SET statement_timeout = 0;`,
      `SET lock_timeout = 0;`,
      `SET client_encoding = 'UTF8';`,
      `SET standard_conforming_strings = on;`,
      `SET check_function_bodies = false;`,
      `SET client_min_messages = warning;`,
      `SET row_security = off;`,
      `BEGIN;`,
      `-- Desabilita temporariamente verificações de triggers para restauração limpa`,
      `SET session_replication_role = 'replica';`,
      ``,
    ];

    for (const tabela of tabelasParaBackup) {
      const res = await client.query(`SELECT * FROM ${tabela};`);
      const rows = res.rows;
      dadosExportados[tabela] = rows;
      contagemTabelas[tabela] = rows.length;
      totalLinhasGerais += rows.length;

      linhasSql.push(`-- ------------------------------------------------------------------------------`);
      linhasSql.push(`-- Dados da Tabela: ${tabela} (${rows.length} registros)`);
      linhasSql.push(`-- ------------------------------------------------------------------------------`);

      if (rows.length > 0) {
        const colunas = Object.keys(rows[0]!);
        const nomesColunas = colunas.map(c => `"${c}"`).join(', ');

        for (const row of rows) {
          const valores = colunas.map(c => escaparValorSql(row[c])).join(', ');
          linhasSql.push(`INSERT INTO "${tabela}" (${nomesColunas}) VALUES (${valores}) ON CONFLICT DO NOTHING;`);
        }
      }
      linhasSql.push(``);
    }

    linhasSql.push(`-- Restaura verificação de triggers e constraints`);
    linhasSql.push(`SET session_replication_role = 'origin';`);
    linhasSql.push(`COMMIT;`);
    linhasSql.push(`-- FIM DO BACKUP`);

    fs.writeFileSync(arquivoSql, linhasSql.join('\n'), 'utf-8');
    fs.writeFileSync(
      arquivoJson,
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          totalTabelas: tabelasParaBackup.length,
          totalLinhas: totalLinhasGerais,
          tabelas: contagemTabelas,
          dados: dadosExportados,
        },
        null,
        2,
      ),
      'utf-8',
    );

    return {
      sucesso: true,
      arquivoSql,
      arquivoJson,
      totalTabelas: tabelasParaBackup.length,
      totalLinhas: totalLinhasGerais,
      tabelas: contagemTabelas,
      timestamp,
    };
  } finally {
    client.release();
    if (deveEncerrarPool) {
      await pool.end();
    }
  }
}

// Execução via terminal: npx tsx database/backup/backup-banco.ts
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  console.log('[FARMAPRO BACKUP] Iniciando rotina de backup do banco de dados...');
  gerarBackupBanco()
    .then(res => {
      console.log(`\n✔ Backup concluído com sucesso!`);
      console.log(`- Arquivo SQL:  ${res.arquivoSql}`);
      console.log(`- Arquivo JSON: ${res.arquivoJson}`);
      console.log(`- Tabelas:      ${res.totalTabelas}`);
      console.log(`- Total Linhas: ${res.totalLinhas}`);
      console.log(`- Detalhe:`, JSON.stringify(res.tabelas, null, 2));
      process.exit(0);
    })
    .catch(err => {
      console.error(`\n❌ Falha no backup do banco:`, err.message || err);
      process.exit(1);
    });
}
