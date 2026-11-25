import dotenv from 'dotenv';
import path from 'node:path';

// Carregar .env se presente (tanto na raiz quanto no subdiretório apps/api)
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), 'apps/api/.env') });

export interface ConfiguracaoBanco {
  connectionString?: string;
  host: string;
  port: number;
  database: string;
  user: string;
  password?: string;
  ssl: boolean;
  sslCa?: string;
  sslRejectUnauthorized: boolean;
  minPool: number;
  maxPool: number;
  timeoutMs: number;
  statementTimeoutMs: number;
  keepAlive: boolean;
}

export function obterConfiguracaoBanco(): ConfiguracaoBanco {
  const isProd = process.env.NODE_ENV === 'production';
  const url = process.env.DATABASE_URL || '';
  const isSupabase = url.includes('supabase.co') || url.includes('supabase.com');
  const sslHabilitado = process.env.DB_SSL === 'true' || isProd || isSupabase;

  // Se DB_SSL_REJECT_UNAUTHORIZED for explicitamente 'true' ou se houver CA configurado, valida estritamente
  const sslRejectUnauthorized = process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true' || !!process.env.DB_SSL_CA;

  return {
    connectionString: process.env.DATABASE_URL,
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'farmapro_dev',
    user: process.env.DB_USER || 'farmapro_app',
    password: process.env.DB_PASSWORD,
    ssl: sslHabilitado,
    sslCa: process.env.DB_SSL_CA,
    sslRejectUnauthorized,
    minPool: Number(process.env.DB_POOL_MIN) || 2,
    maxPool: Number(process.env.DB_POOL_MAX) || 15,
    timeoutMs: Number(process.env.DB_TIMEOUT_MS) || 10000,
    statementTimeoutMs: Number(process.env.DB_STATEMENT_TIMEOUT_MS) || 30000,
    keepAlive: process.env.DB_KEEPALIVE !== 'false',
  };
}
