import { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { obterPool, fecharPool, verificarSaudeBanco, executarTransacaoTenant } from '../db/pool.js';
import pg from 'pg';

declare module 'fastify' {
  interface FastifyInstance {
    db: {
      pool: pg.Pool;
      verificarSaude: typeof verificarSaudeBanco;
      executarTransacaoTenant: typeof executarTransacaoTenant;
    };
  }
}

/**
 * Plugin Fastify para injeção e gerenciamento do ciclo de vida do PostgreSQL.
 * Utiliza fastify-plugin para quebrar o encapsulamento e disponibilizar fastify.db em todas as rotas.
 */
async function pluginDatabaseCallback(fastify: FastifyInstance): Promise<void> {
  const pool = obterPool();

  fastify.decorate('db', {
    pool,
    verificarSaude: verificarSaudeBanco,
    executarTransacaoTenant,
  });

  // Encerramento gracioso das conexões ativas ao parar o servidor
  fastify.addHook('onClose', async () => {
    fastify.log.info('Encerrando pool de conexões do PostgreSQL...');
    await fecharPool();
  });
}

export const pluginDatabase = fp(pluginDatabaseCallback, {
  name: 'plugin-database',
});
