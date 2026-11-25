import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), 'apps/api/.env') });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ResultadoRestauracao {
  sucesso: boolean;
  arquivoUtilizado: string;
  totalTabelasAfetadas: number;
  totalLinhasRestauradas: number;
  tempoMs: number;
}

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
 * Restaura um backup do banco a partir de um arquivo .sql ou .json gerado pelo FarmaPro.
 */
export async function restaurarBackupBanco(
  caminhoArquivoBackup?: string,
  poolOverride?: any,
): Promise<ResultadoRestauracao> {
  const inicio = Date.now();
  const dumpsDir = path.resolve(__dirname, 'dumps');

  let arquivo = caminhoArquivoBackup;

  // Se nenhum arquivo foi especificado, pega o arquivo de dump mais recente
  if (!arquivo) {
    if (!fs.existsSync(dumpsDir)) {
      throw new Error(`Diretório de dumps não encontrado: ${dumpsDir}`);
    }
    const arquivos = fs
      .readdirSync(dumpsDir)
      .filter(f => f.endsWith('.sql') || f.endsWith('.json'))
      .sort()
      .reverse();

    if (arquivos.length === 0) {
      throw new Error(`Nenhum arquivo de backup encontrado em ${dumpsDir}`);
    }
    arquivo = path.join(dumpsDir, arquivos[0]!);
  }

  if (!fs.existsSync(arquivo)) {
    throw new Error(`Arquivo de backup não encontrado: ${arquivo}`);
  }

  const connectionString = process.env.DATABASE_URL;
  let pool = poolOverride;
  let deveEncerrarPool = false;

  if (!pool) {
    if (!connectionString) {
      throw new Error(
        'DATABASE_URL não configurada no ambiente. Impossível restaurar backup sem conexão com o banco.',
      );
    }
    pool = new pg.Pool({
      connectionString,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
      connectionTimeoutMillis: 10000,
    });
    deveEncerrarPool = true;
  }

  const client = await pool.connect();
  let totalTabelas = 0;
  let totalLinhas = 0;

  try {
    const conteudo = fs.readFileSync(arquivo, 'utf-8');

    if (arquivo.endsWith('.json')) {
      const dump = JSON.parse(conteudo);
      const tabelas = dump.dados || {};
      totalTabelas = Object.keys(tabelas).length;

      await client.query('BEGIN');
      try {
        await client.query("SET session_replication_role = 'replica';");

        for (const [tabela, rows] of Object.entries(tabelas) as [string, any[]][]) {
          if (!Array.isArray(rows) || rows.length === 0) continue;
          totalLinhas += rows.length;

          const colunas = Object.keys(rows[0]!);
          const nomesColunas = colunas.map(c => `"${c}"`).join(', ');

          for (const row of rows) {
            const valores = colunas.map(c => escaparValorSql(row[c])).join(', ');
            await client.query(
              `INSERT INTO "${tabela}" (${nomesColunas}) VALUES (${valores}) ON CONFLICT DO NOTHING;`,
            );
          }
        }

        await client.query("SET session_replication_role = 'origin';");
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    } else {
      // Arquivo SQL
      await client.query(conteudo);
      // Conta tabelas afetadas pelas instruções do SQL
      const matches = conteudo.match(/-- Dados da Tabela: (\w+) \((\d+) registros\)/g) || [];
      totalTabelas = matches.length;
      for (const m of matches) {
        const num = m.match(/\((\d+) registros\)/);
        if (num && num[1]) totalLinhas += parseInt(num[1], 10);
      }
    }

    return {
      sucesso: true,
      arquivoUtilizado: arquivo,
      totalTabelasAfetadas: totalTabelas,
      totalLinhasRestauradas: totalLinhas,
      tempoMs: Date.now() - inicio,
    };
  } finally {
    client.release();
    if (deveEncerrarPool) {
      await pool.end();
    }
  }
}

// Execução via terminal: npx tsx database/backup/restaurar-banco.ts [arquivo]
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const arquivoParam = process.argv[2];
  console.log('[FARMAPRO RESTAURAÇÃO] Iniciando rotina de restauração do banco...');
  restaurarBackupBanco(arquivoParam)
    .then(res => {
      console.log(`\n✔ Restauração concluída com sucesso!`);
      console.log(`- Arquivo:  ${res.arquivoUtilizado}`);
      console.log(`- Tabelas:  ${res.totalTabelasAfetadas}`);
      console.log(`- Linhas:   ${res.totalLinhasRestauradas}`);
      console.log(`- Tempo:    ${res.tempoMs}ms`);
      process.exit(0);
    })
    .catch(err => {
      console.error(`\n❌ Falha na restauração do banco:`, err.message || err);
      process.exit(1);
    });
}
