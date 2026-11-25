import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { CargosService, CriarCargoInput } from '../services/cargos.service.js';
import {
  exigirTenantAutenticado,
  exigirPermissao,
  bloquearOrigemPinParaOperacaoSensivel,
} from '../middlewares/auth.middleware.js';

export async function rotasCargos(fastify: FastifyInstance): Promise<void> {
  /**
   * GET /api/cargos/permissoes-catalogo
   * Catálogo de todas as permissões atômicas disponíveis.
   */
  fastify.get('/api/cargos/permissoes-catalogo', {
    preHandler: [exigirTenantAutenticado],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const catalogo = await fastify.db.executarTransacaoTenant(request.tenant!, async (client) => {
      return await CargosService.listarCatalogoPermissoes(client);
    });
    return reply.send({
      sucesso: true,
      dados: catalogo,
    });
  });

  /**
   * GET /api/cargos
   * Lista todos os cargos da empresa ativa.
   */
  fastify.get('/api/cargos', {
    preHandler: [exigirTenantAutenticado],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const tenant = request.tenant!;
    const cargos = await fastify.db.executarTransacaoTenant(tenant, async (client) => {
      return await CargosService.listarCargos(client, tenant.empresaId);
    });

    return reply.send({
      sucesso: true,
      dados: cargos,
    });
  });

  /**
   * POST /api/cargos
   * Cadastra novo cargo funcional na empresa.
   */
  fastify.post('/api/cargos', {
    preHandler: [
      exigirTenantAutenticado,
      exigirPermissao('cargos:gerenciar'),
      bloquearOrigemPinParaOperacaoSensivel,
    ],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const tenant = request.tenant!;
    const body = request.body as CriarCargoInput;

    if (!body.nome || !body.nivelAcesso) {
      return reply.status(400).send({
        sucesso: false,
        erro: 'DADOS_INCOMPLETOS',
        mensagem: 'Nome do cargo e nível de acesso são obrigatórios.',
      });
    }

    try {
      const novoCargo = await fastify.db.executarTransacaoTenant(tenant, async (client) => {
        return await CargosService.criarCargo(client, tenant.empresaId, body);
      });
      return reply.status(201).send({
        sucesso: true,
        dados: novoCargo,
        mensagem: 'Cargo cadastrado com sucesso.',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao criar cargo';
      return reply.status(400).send({
        sucesso: false,
        erro: 'ERRO_CRIACAO_CARGO',
        mensagem: msg,
      });
    }
  });

  /**
   * PUT /api/cargos/:id
   * Atualiza nome, descrição e matriz de permissões do cargo.
   */
  fastify.put('/api/cargos/:id', {
    preHandler: [
      exigirTenantAutenticado,
      exigirPermissao('cargos:gerenciar'),
      bloquearOrigemPinParaOperacaoSensivel,
    ],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const tenant = request.tenant!;
    const { id: cargoId } = request.params as { id: string };
    const body = request.body as Partial<CriarCargoInput>;

    try {
      await fastify.db.executarTransacaoTenant(tenant, async (client) => {
        await CargosService.atualizarCargo(client, tenant.empresaId, cargoId, body);
      });
      return reply.send({
        sucesso: true,
        mensagem: 'Cargo e permissões atualizados com sucesso.',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao atualizar cargo';
      return reply.status(400).send({
        sucesso: false,
        erro: 'ERRO_ATUALIZACAO_CARGO',
        mensagem: msg,
      });
    }
  });
}
