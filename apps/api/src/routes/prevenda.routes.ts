import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { CriarPreVendaDTO } from '@farmapro/shared';
import { PreVendaService } from '../services/prevenda.service.js';
import {
  exigirTenantAutenticado,
  exigirPermissao,
} from '../middlewares/auth.middleware.js';

/**
 * Idempotência de criação de pré-venda:
 * evita duplicidade quando o frontend repete a requisição após timeout/erro de rede.
 * A chave é isolada por empresa + filial e expira após 10 minutos.
 */
const JANELA_IDEMPOTENCIA_MS = 10 * 60 * 1000;
const cacheIdempotencia = new Map<
  string,
  { expiraEm: number; statusCode: number; corpo: unknown }
>();
const criacoesEmAndamento = new Map<
  string,
  Promise<{ statusCode: number; corpo: unknown }>
>();

function obterChaveIdempotencia(
  request: FastifyRequest,
  tenant: { empresaId: string; filialId?: string },
): string | null {
  const bruta = request.headers['x-idempotency-key'];
  const chave = Array.isArray(bruta) ? bruta[0] : bruta;
  if (!chave || !String(chave).trim()) {
    return null;
  }
  return `${tenant.empresaId}:${tenant.filialId || ''}:${String(chave).trim()}`;
}

function obterIdempotenciaValida(chave: string) {
  const registrado = cacheIdempotencia.get(chave);
  if (!registrado) return null;
  if (registrado.expiraEm <= Date.now()) {
    cacheIdempotencia.delete(chave);
    return null;
  }
  return registrado;
}

function limparCacheIdempotenciaExpirado(): void {
  if (cacheIdempotencia.size < 500) return;
  const agora = Date.now();
  for (const [k, v] of cacheIdempotencia.entries()) {
    if (v.expiraEm <= agora) {
      cacheIdempotencia.delete(k);
    }
  }
}

function ehErroConexaoOuBancoIndisponivel(err: unknown): boolean {
  if (!err || typeof err !== 'object') return !process.env.DATABASE_URL;
  const e = err as { message?: string; code?: string; name?: string; aggregateErrors?: unknown[] };
  const msg = `${e.message || ''} ${e.code || ''} ${e.name || ''} ${JSON.stringify(e.aggregateErrors || [])}`;
  return (
    msg.includes('ECONNREFUSED') ||
    msg.includes('connection') ||
    msg.includes('connect') ||
    msg.includes('timeout') ||
    msg.includes('AggregateError') ||
    msg.includes('ENOTFOUND') ||
    msg.includes('EHOSTUNREACH') ||
    !process.env.DATABASE_URL
  );
}

export async function rotasPreVenda(fastify: FastifyInstance): Promise<void> {

  /**
   * GET /api/pre-vendas/produtos
   * Consulta de medicamentos e produtos para a tela de Balcão.
   */
  fastify.get(
    '/api/pre-vendas/produtos',
    {
      preHandler: [
        exigirTenantAutenticado,
        exigirPermissao('balcao:consultar'),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const tenant = request.tenant!;
      const query = request.query as { q?: string };
      const termo = query.q || '';

      if (!termo || termo.trim().length < 2) {
        return reply.status(200).send({
          sucesso: true,
          produtos: [],
        });
      }

      try {
        const produtos = await fastify.db.executarTransacaoTenant(tenant, async (client) => {
          return await PreVendaService.consultarProdutosBalcao(
            client,
            tenant,
            termo
          );
        });

        return reply.status(200).send({
          sucesso: true,
          produtos,
        });
      } catch (err: any) {
        request.log.error(err, 'Erro ao consultar produtos no balcão');
        if (process.env.NODE_ENV !== 'production' && ehErroConexaoOuBancoIndisponivel(err)) {
          return reply.status(200).send({
            sucesso: true,
            produtos: [],
          });
        }
        return reply.status(500).send({
          sucesso: false,
          erro: 'ERRO_CONSULTAR_PRODUTOS',
          mensagem: err.message || 'Erro ao consultar produtos no balcão',
        });
      }
    }
  );

  /**
   * POST /api/pre-vendas
   * Gera uma comanda / pré-venda no balcão de atendimento.
   */
  fastify.post(
    '/api/pre-vendas',
    {
      preHandler: [
        exigirTenantAutenticado,
        exigirPermissao('pre_venda:criar'),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const tenant = request.tenant!;
      const body = request.body as CriarPreVendaDTO;
      const chaveIdempotencia = obterChaveIdempotencia(request, tenant);

      const executarCriacao = async (): Promise<{ statusCode: number; corpo: unknown }> => {
        const preVenda = await fastify.db.executarTransacaoTenant(tenant, async (client) => {
          return await PreVendaService.criarPreVenda(client, tenant, body);
        });

        return {
          statusCode: 201,
          corpo: {
            sucesso: true,
            preVenda,
            mensagem: `Comanda ${preVenda.codigoComanda} gerada com sucesso!`,
          },
        };
      };

      try {
        // Sem chave: comportamento tradicional (cada chamada cria uma nova comanda).
        if (!chaveIdempotencia) {
          const resultado = await executarCriacao();
          return reply.status(resultado.statusCode).send(resultado.corpo);
        }

        // Repetição idêntica já concluída: devolve exatamente a mesma resposta, sem reinserir.
        const registrado = obterIdempotenciaValida(chaveIdempotencia);
        if (registrado) {
          return reply
            .status(registrado.statusCode)
            .header('x-idempotente', 'true')
            .send(registrado.corpo);
        }

        // Repetição concorrente: aguarda a criação que já está em andamento.
        const emAndamento = criacoesEmAndamento.get(chaveIdempotencia);
        if (emAndamento) {
          const resultado = await emAndamento;
          return reply
            .status(resultado.statusCode)
            .header('x-idempotente', 'true')
            .send(resultado.corpo);
        }

        const promessa = executarCriacao();
        criacoesEmAndamento.set(chaveIdempotencia, promessa);

        try {
          const resultado = await promessa;
          limparCacheIdempotenciaExpirado();
          cacheIdempotencia.set(chaveIdempotencia, {
            ...resultado,
            expiraEm: Date.now() + JANELA_IDEMPOTENCIA_MS,
          });
          return reply
            .status(resultado.statusCode)
            .header('x-idempotente', 'true')
            .send(resultado.corpo);
        } finally {
          criacoesEmAndamento.delete(chaveIdempotencia);
        }
      } catch (err: any) {
        request.log.error(err, 'Erro ao gerar comanda de pré-venda');
        return reply.status(400).send({
          sucesso: false,
          mensagem: err.message || 'Erro ao gerar pré-venda',
        });
      }
    }
  );

  /**
   * PUT /api/pre-vendas/:id
   * Atualiza comanda / pré-venda no balcão mantendo rigorosamente o código original.
   */
  fastify.put(
    '/api/pre-vendas/:id',
    {
      preHandler: [
        exigirTenantAutenticado,
        exigirPermissao('pre_venda:criar'),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const tenant = request.tenant!;
      const params = request.params as { id: string };
      const body = request.body as CriarPreVendaDTO;

      try {
        const preVenda = await fastify.db.executarTransacaoTenant(tenant, async (client) => {
          return await PreVendaService.atualizarPreVenda(
            client,
            tenant,
            params.id,
            body
          );
        });

        return reply.status(200).send({
          sucesso: true,
          preVenda,
          mensagem: `Comanda ${preVenda.codigoComanda} atualizada com sucesso!`,
        });
      } catch (err: any) {
        request.log.error(err, `Erro ao atualizar comanda de pré-venda ${params.id}`);
        return reply.status(400).send({
          sucesso: false,
          mensagem: err.message || 'Erro ao atualizar pré-venda',
        });
      }
    }
  );

  /**
   * GET /api/pre-vendas/comanda/:codigo
   * Busca e valida comanda para o Caixa/PDV ou Balcão.
   */
  fastify.get(
    '/api/pre-vendas/comanda/:codigo',
    {
      preHandler: [
        exigirTenantAutenticado,
        async (request: FastifyRequest, reply: FastifyReply) => {
          // Permite operador de caixa ('pdv:acesso') ou balconista ('pre_venda:consultar')
          const permissions = (request as any).usuario?.permissoes || [];
          const podeAcessar =
            permissions.includes('pdv:acesso') ||
            permissions.includes('pre_venda:consultar') ||
            permissions.includes('balcao:consultar');

          if (!podeAcessar) {
            return reply.status(403).send({
              sucesso: false,
              mensagem: 'Acesso negado: permissão necessária para consultar comandas.',
            });
          }
        },
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const tenant = request.tenant!;
      const params = request.params as { codigo: string };

      try {
        const preVenda = await fastify.db.executarTransacaoTenant(tenant, async (client) => {
          return await PreVendaService.buscarPorCodigo(
            client,
            tenant,
            params.codigo
          );
        });

        return reply.status(200).send({
          sucesso: true,
          preVenda,
        });
      } catch (err: any) {
        request.log.error(err, `Erro ao buscar comanda ${params.codigo}`);
        return reply.status(404).send({
          sucesso: false,
          mensagem: err.message || 'Comanda não encontrada',
        });
      }
    }
  );

  /**
   * POST /api/pre-vendas/recuperar
   * ÚNICO caminho de recuperação de Pré-Venda para a sacola do Balcão.
   *
   * Recebe o número público de 5 dígitos (lido por código de barras ou digitado)
   * e a identificação da sessão do Painel de Venda. Aplica validade de 24 horas,
   * bloqueio permanente após compra paga e reserva atômica da pré-venda.
   *
   * Deliberadamente NÃO aceita 'pdv:acesso': o módulo de Caixa não possui
   * rotina de recuperação.
   */
  fastify.post(
    '/api/pre-vendas/recuperar',
    {
      preHandler: [
        exigirTenantAutenticado,
        async (request: FastifyRequest, reply: FastifyReply) => {
          const permissions = (request as any).usuario?.permissoes || [];
          const podeRecuperar =
            permissions.includes('pre_venda:consultar') ||
            permissions.includes('balcao:consultar');

          if (!podeRecuperar) {
            return reply.status(403).send({
              sucesso: false,
              mensagem:
                'Acesso negado: a recuperação de pré-venda é exclusiva do Painel de Venda.',
            });
          }
        },
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const tenant = request.tenant!;
      const body = (request.body || {}) as {
        codigo?: unknown;
        sessaoId?: unknown;
      };

      const codigo = String(body.codigo ?? '').trim();
      const sessaoId = String(body.sessaoId ?? '').trim();

      if (!codigo) {
        return reply.status(400).send({
          sucesso: false,
          mensagem: 'Informe o número de 5 dígitos ou o código de barras da pré-venda.',
        });
      }

      if (!sessaoId) {
        return reply.status(400).send({
          sucesso: false,
          mensagem: 'Sessão do Painel de Venda não identificada.',
        });
      }

      try {
        const preVenda = await fastify.db.executarTransacaoTenant(tenant, async (client) => {
          return await PreVendaService.recuperarPreVenda(client, tenant, codigo, sessaoId);
        });

        return reply.status(200).send({
          sucesso: true,
          preVenda,
          situacao: 'RECUPERADA',
        });
      } catch (err: any) {
        request.log.warn(err, `Recuperação de pré-venda recusada: ${codigo}`);
        const mensagem = err.message || 'Não foi possível recuperar a pré-venda.';
        const bloqueio =
          typeof mensagem === 'string' && mensagem.startsWith('PRÉ-VENDA');
        return reply.status(bloqueio ? 409 : 404).send({
          sucesso: false,
          mensagem,
        });
      }
    },
  );

  /**
   * GET /api/pre-vendas/pendentes
   * Lista comandas com status PENDENTE para a filial.
   */
  fastify.get(
    '/api/pre-vendas/pendentes',
    {
      preHandler: [
        exigirTenantAutenticado,
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const tenant = request.tenant!;

      try {
        const preVendas = await fastify.db.executarTransacaoTenant(tenant, async (client) => {
          return await PreVendaService.listarPendentes(client, tenant);
        });

        return reply.status(200).send({
          sucesso: true,
          preVendas,
        });
      } catch (err: any) {
        request.log.error(err, 'Erro ao listar pré-vendas pendentes');
        if (process.env.NODE_ENV !== 'production' && ehErroConexaoOuBancoIndisponivel(err)) {
          return reply.status(200).send({
            sucesso: true,
            preVendas: [],
          });
        }
        return reply.status(500).send({
          sucesso: false,
          erro: 'ERRO_LISTAGEM_COMANDAS',
          mensagem: err.message || 'Erro ao listar comandas',
        });
      }
    }
  );

  /**
   * GET /api/pre-vendas/pesquisar
   * Pesquisa inteligente de pré-vendas por nome, CPF (normalizado) ou código.
   */
  fastify.get(
    '/api/pre-vendas/pesquisar',
    {
      preHandler: [
        exigirTenantAutenticado,
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const tenant = request.tenant!;
      const query = request.query as { q?: string };
      const termo = query.q || '';

      try {
        const preVendas = await fastify.db.executarTransacaoTenant(tenant, async (client) => {
          return await PreVendaService.pesquisarPreVendas(client, tenant, termo);
        });

        return reply.status(200).send({
          sucesso: true,
          preVendas,
        });
      } catch (err: any) {
        request.log.error(err, 'Erro ao pesquisar pré-vendas');
        if (process.env.NODE_ENV !== 'production' && ehErroConexaoOuBancoIndisponivel(err)) {
          return reply.status(200).send({
            sucesso: true,
            preVendas: [],
          });
        }
        return reply.status(500).send({
          sucesso: false,
          erro: 'ERRO_PESQUISAR_PREVENDAS',
          mensagem: err.message || 'Erro ao pesquisar pré-vendas',
        });
      }
    }
  );

  /**
   * POST /api/pre-vendas/:id/cancelar
   * Cancela uma pré-venda.
   */
  fastify.post(
    '/api/pre-vendas/:id/cancelar',
    {
      preHandler: [
        exigirTenantAutenticado,
        exigirPermissao('pre_venda:cancelar'),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const tenant = request.tenant!;
      const params = request.params as { id: string };
      const body = request.body as { motivo?: string };

      try {
        await fastify.db.executarTransacaoTenant(tenant, async (client) => {
          await PreVendaService.cancelarPreVenda(
            client,
            tenant,
            params.id,
            body.motivo || 'Cancelado pelo usuário'
          );
        });

        return reply.status(200).send({
          sucesso: true,
          mensagem: 'Pré-venda cancelada com sucesso.',
        });
      } catch (err: any) {
        request.log.error(err, `Erro ao cancelar pré-venda ${params.id}`);
        return reply.status(400).send({
          sucesso: false,
          mensagem: err.message || 'Erro ao cancelar pré-venda',
        });
      }
    }
  );

  /**
   * DELETE /api/pre-vendas/:id
   * Exclusão de comanda pendente no balcão.
   */
  fastify.delete(
    '/api/pre-vendas/:id',
    {
      preHandler: [
        exigirTenantAutenticado,
        exigirPermissao('pre_venda:criar'),
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const tenant = request.tenant!;
      const params = request.params as { id: string };

      try {
        await fastify.db.executarTransacaoTenant(tenant, async (client) => {
          await PreVendaService.excluirPreVenda(
            client,
            tenant,
            params.id
          );
        });

        return reply.status(200).send({
          sucesso: true,
          mensagem: 'Pré-venda excluída com sucesso.',
        });
      } catch (err: any) {
        request.log.error(err, `Erro ao excluir pré-venda ${params.id}`);
        return reply.status(400).send({
          sucesso: false,
          mensagem: err.message || 'Erro ao excluir pré-venda',
        });
      }
    }
  );

  /**
   * GET /api/pre-vendas/:id
   * Busca comanda de pré-venda por ID (UUID) ou código.
   */
  fastify.get(
    '/api/pre-vendas/:id',
    {
      preHandler: [
        exigirTenantAutenticado,
      ],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const tenant = request.tenant!;
      const params = request.params as { id: string };

      try {
        const preVenda = await fastify.db.executarTransacaoTenant(tenant, async (client) => {
          return await PreVendaService.buscarPorCodigo(
            client,
            tenant,
            params.id
          );
        });

        return reply.status(200).send({
          sucesso: true,
          preVenda,
        });
      } catch (err: any) {
        request.log.error(err, `Erro ao buscar pré-venda ${params.id}`);
        return reply.status(404).send({
          sucesso: false,
          mensagem: err.message || 'Pré-venda não encontrada',
        });
      }
    }
  );
}
