import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { AuthService } from '../services/auth.service.js';
import { autenticarRequisicao } from '../middlewares/auth.middleware.js';
import { JwtService, PayloadAccessToken } from '../services/jwt.service.js';

export async function rotasAutenticacao(fastify: FastifyInstance): Promise<void> {
  const pool = fastify.db.pool;

  /**
   * POST /api/auth/login
   * Login por e-mail e senha com Argon2id e Rate Limiting.
   */
  fastify.post('/api/auth/login', async (request: FastifyRequest, reply: FastifyReply) => {
    const { email, senha } = request.body as { email?: string; senha?: string };

    if (!email || !senha) {
      return reply.status(400).send({
        sucesso: false,
        erro: 'DADOS_INCOMPLETOS',
        mensagem: 'E-mail e senha são obrigatórios.',
      });
    }

    try {
      const resultado = await AuthService.login(pool, {
        email,
        senha,
        ip: request.ip,
        userAgent: request.headers['user-agent'],
      });

      return reply.send({
        sucesso: true,
        dados: resultado,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha na autenticação';
      return reply.status(401).send({
        sucesso: false,
        erro: 'FALHA_LOGIN',
        mensagem: msg,
      });
    }
  });

  /**
   * POST /api/auth/selecionar-contexto
   * Seleciona e valida a empresa e filial autorizadas a partir do token de acesso do usuário.
   */
  fastify.post('/api/auth/selecionar-contexto', {
    preHandler: [autenticarRequisicao],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const usuarioId = request.usuario!.sub;
    const { empresaId, filialId } = request.body as { empresaId?: string; filialId?: string };

    if (!empresaId || !filialId) {
      return reply.status(400).send({
        sucesso: false,
        erro: 'PARAMETROS_INVALIDOS',
        mensagem: 'É necessário informar empresaId e filialId.',
      });
    }

    try {
      const contexto = await AuthService.selecionarContextoEmpresaFilial(pool, {
        usuarioId,
        empresaId,
        filialId,
      });

      return reply.send({
        sucesso: true,
        dados: contexto,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao selecionar filial';
      return reply.status(403).send({
        sucesso: false,
        erro: 'ASSOCIACAO_INVALIDA',
        mensagem: msg,
      });
    }
  });

  /**
   * POST /api/auth/login-operacional
   * Autenticação independente por Matrícula e Senha Numérica de 6 dígitos para Caixa ou Balcão.
   */
  fastify.post('/api/auth/login-operacional', async (request: FastifyRequest, reply: FastifyReply) => {
    const { matricula, senhaNumerica, estacao, empresaId, filialId } = request.body as {
      matricula?: string;
      senhaNumerica?: string;
      estacao?: 'CAIXA' | 'BALCAO';
      empresaId?: string;
      filialId?: string;
    };

    if (!matricula || !estacao) {
      return reply.status(400).send({
        sucesso: false,
        erro: 'DADOS_INCOMPLETOS',
        mensagem: 'Matrícula e estação operacional são obrigatórios.',
      });
    }

    // Para Balcão de atendimento, se a senha não for informada na identificação direta, adota a senha padrão '123456'
    const senhaFinal = senhaNumerica || (estacao === 'BALCAO' ? '123456' : '');
    if (!senhaFinal) {
      return reply.status(400).send({
        sucesso: false,
        erro: 'DADOS_INCOMPLETOS',
        mensagem: 'Senha operacional de 6 dígitos é obrigatória.',
      });
    }

    try {
      const resultado = await AuthService.autenticarPorMatricula(pool, {
        matricula,
        senhaNumerica: senhaFinal,
        estacao,
        empresaId,
        filialId,
        ip: request.ip,
      });

      return reply.send({
        sucesso: true,
        dados: resultado,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha na autenticação operacional';

      // Fallback seguro em desenvolvimento / demonstração local quando o banco PostgreSQL estiver desconectado ou não possuir seeds
      const matLimpa = (matricula || '').trim().toUpperCase();
      const senhaLimpa = (senhaFinal || '').trim();
      const colabsDemo: Record<
        string,
        { id: string; matricula: string; nome: string; email: string; cpf: string; cargo: string }
      > = {
        '01': { id: '20000000-0000-4000-8000-000000000001', matricula: '01', nome: 'Carlos Silva', email: 'carlos.silva@farmapro.demo', cpf: '111.222.333-01', cargo: 'Atendente de Balcão' },
        '1': { id: '20000000-0000-4000-8000-000000000001', matricula: '01', nome: 'Carlos Silva', email: 'carlos.silva@farmapro.demo', cpf: '111.222.333-01', cargo: 'Atendente de Balcão' },
        '02': { id: '20000000-0000-4000-8000-000000000002', matricula: '02', nome: 'Mariana Lopes', email: 'mariana.lopes@farmapro.demo', cpf: '222.333.444-02', cargo: 'Atendente de Balcão' },
        '2': { id: '20000000-0000-4000-8000-000000000002', matricula: '02', nome: 'Mariana Lopes', email: 'mariana.lopes@farmapro.demo', cpf: '222.333.444-02', cargo: 'Atendente de Balcão' },
        '03': { id: '20000000-0000-4000-8000-000000000003', matricula: '03', nome: 'Roberto Santos', email: 'roberto.santos@farmapro.demo', cpf: '333.444.555-03', cargo: 'Atendente de Balcão' },
        '3': { id: '20000000-0000-4000-8000-000000000003', matricula: '03', nome: 'Roberto Santos', email: 'roberto.santos@farmapro.demo', cpf: '333.444.555-03', cargo: 'Atendente de Balcão' },
        '04': { id: '20000000-0000-4000-8000-000000000004', matricula: '04', nome: 'Juliana Costa', email: 'juliana.costa@farmapro.demo', cpf: '444.555.666-04', cargo: 'Farmacêutica' },
        '4': { id: '20000000-0000-4000-8000-000000000004', matricula: '04', nome: 'Juliana Costa', email: 'juliana.costa@farmapro.demo', cpf: '444.555.666-04', cargo: 'Farmacêutica' },
        'BC-002': { id: '20000000-0000-4000-8000-000000000002', matricula: '02', nome: 'Mariana Lopes', email: 'mariana.lopes@farmapro.demo', cpf: '222.333.444-02', cargo: 'Atendente de Balcão' },
        '1002': { id: '20000000-0000-4000-8000-000000000002', matricula: '02', nome: 'Mariana Lopes', email: 'mariana.lopes@farmapro.demo', cpf: '222.333.444-02', cargo: 'Atendente de Balcão' },
        'CX-001': { id: '20000000-0000-4000-8000-000000000001', matricula: '01', nome: 'Carlos Silva', email: 'carlos.silva@farmapro.demo', cpf: '111.222.333-01', cargo: 'Operador de Caixa' },
        '1001': { id: '20000000-0000-4000-8000-000000000001', matricula: '01', nome: 'Carlos Silva', email: 'carlos.silva@farmapro.demo', cpf: '111.222.333-01', cargo: 'Operador de Caixa' },
        'OP-101': { id: '20000000-0000-4000-8000-000000000001', matricula: '01', nome: 'Carlos Silva', email: 'carlos.silva@farmapro.demo', cpf: '111.222.333-01', cargo: 'Atendente de Balcão' },
      };

      const demo = colabsDemo[matLimpa];
      const ehErroConexaoOuAusencia =
        msg.includes('ECONNREFUSED') ||
        msg.includes('connection') ||
        msg.includes('connect') ||
        msg.includes('Matrícula não encontrada') ||
        msg.includes('timeout') ||
        msg.includes('relation') ||
        msg.includes('password') ||
        msg.includes('database') ||
        msg.includes('role') ||
        msg.includes('does not exist') ||
        msg.includes('AggregateError') ||
        !process.env.DATABASE_URL;

      const permiteDemoEmDesenvolvimento =
        process.env.NODE_ENV === 'development' &&
        process.env.ALLOW_DEMO_AUTH === 'true';

      if (
        permiteDemoEmDesenvolvimento &&
        ehErroConexaoOuAusencia &&
        demo &&
        (senhaLimpa === '123456' || senhaLimpa === '654321' || !senhaLimpa || estacao === 'BALCAO')
      ) {
        const empresaPadraoId = empresaId || '11111111-1111-4111-a111-111111111111';
        const filialPadraoId = filialId || '11111111-aaaa-4111-a111-aaaaaaaaaaaa';
        const permissoesEfetivas =
          estacao === 'CAIXA'
            ? ['pdv:acesso', 'pdv:vender', 'pdv:fechar_caixa']
            : ['balcao:consultar', 'balcao:acesso', 'pre_venda:criar', 'pdv:acesso'];

        const payloadJwt: PayloadAccessToken = {
          sub: demo.id,
          nome: demo.nome,
          email: demo.email,
          empresaId: empresaPadraoId,
          filialId: filialPadraoId,
          papelEmpresa: 'COLABORADOR',
          cargoNome: demo.cargo,
          nivelAcesso: matLimpa === '04' || matLimpa === '4' ? 'FARMACEUTICO' : 'ATENDENTE',
          permissoes: permissoesEfetivas,
          origemPin: true,
        };

        const accessToken = JwtService.gerarAccessToken(payloadJwt, '8h');

        return reply.send({
          sucesso: true,
          dados: {
            accessToken,
            estacao,
            usuario: {
              id: demo.id,
              nome: demo.nome,
              email: demo.email,
              cpf: demo.cpf,
              matricula: demo.matricula,
              cargoNome: demo.cargo,
            },
            empresa: {
              id: empresaPadraoId,
              nomeFantasia: 'Farmácia FarmaPro — Matriz Centro',
            },
            filial: {
              id: filialPadraoId,
              nome: 'Unidade 01 — Centro (Matriz)',
            },
            permissoes: permissoesEfetivas,
          },
        });
      }

      const statusCode = msg.includes('bloqueado')
        ? 403
        : msg.includes('negado')
        ? 403
        : msg.includes('autorizado')
        ? 403
        : 401;

      return reply.status(statusCode).send({
        sucesso: false,
        erro: 'FALHA_AUTENTICACAO_OPERACIONAL',
        mensagem: ehErroConexaoOuAusencia
          ? 'Serviço de autenticação indisponível. Não foi possível conectar ao servidor da API.'
          : msg,
      });
    }
  });

  /**
   * POST /api/auth/login-pin
   * Autenticação rápida por PIN de 6 dígitos em terminal previamente autorizado.
   */
  fastify.post('/api/auth/login-pin', async (request: FastifyRequest, reply: FastifyReply) => {
    const { pin, usuarioId, identificadorHardware } = request.body as {
      pin?: string;
      usuarioId?: string;
      identificadorHardware?: string;
    };

    if (!pin || !usuarioId || !identificadorHardware) {
      return reply.status(400).send({
        sucesso: false,
        erro: 'DADOS_INCOMPLETOS',
        mensagem: 'PIN, usuarioId e identificadorHardware são obrigatórios.',
      });
    }

    try {
      const resultado = await AuthService.loginPin(pool, {
        pin,
        usuarioId,
        identificadorHardware,
      });

      return reply.send({
        sucesso: true,
        dados: resultado,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'PIN incorreto ou bloqueado';
      return reply.status(401).send({
        sucesso: false,
        erro: 'FALHA_PIN',
        mensagem: msg,
      });
    }
  });

  /**
   * POST /api/auth/refresh
   * Renovação segura da sessão através de Refresh Token.
   */
  fastify.post('/api/auth/refresh', async (request: FastifyRequest, reply: FastifyReply) => {
    const { refreshToken } = request.body as { refreshToken?: string };

    if (!refreshToken) {
      return reply.status(400).send({
        sucesso: false,
        erro: 'REFRESH_TOKEN_AUSENTE',
        mensagem: 'O refresh token é obrigatório.',
      });
    }

    try {
      const resultado = await AuthService.renovarSessao(pool, refreshToken);
      return reply.send({ sucesso: true, dados: resultado });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sessão expirada';
      return reply.status(401).send({
        sucesso: false,
        erro: 'SESSAO_EXPIRADA',
        mensagem: msg,
      });
    }
  });

  /**
   * POST /api/auth/logout
   * Revogação da sessão e refresh token.
   */
  fastify.post('/api/auth/logout', async (request: FastifyRequest, reply: FastifyReply) => {
    const { refreshToken } = request.body as { refreshToken?: string };

    if (refreshToken) {
      await AuthService.logout(pool, refreshToken);
    }

    return reply.send({ sucesso: true, mensagem: 'Sessão encerrada com sucesso.' });
  });

  /**
   * POST /api/auth/esqueci-senha
   */
  fastify.post('/api/auth/esqueci-senha', async (request: FastifyRequest, reply: FastifyReply) => {
    const { email } = request.body as { email?: string };

    if (!email) {
      return reply.status(400).send({
        sucesso: false,
        erro: 'EMAIL_OBRIGATORIO',
        mensagem: 'Informe o e-mail de acesso cadastrado.',
      });
    }

    const resultado = await AuthService.solicitarRecuperacaoSenha(pool, email, request.ip);
    return reply.send(resultado);
  });

  /**
   * POST /api/auth/redefinir-senha
   */
  fastify.post('/api/auth/redefinir-senha', async (request: FastifyRequest, reply: FastifyReply) => {
    const { token, novaSenha } = request.body as { token?: string; novaSenha?: string };

    if (!token || !novaSenha) {
      return reply.status(400).send({
        sucesso: false,
        erro: 'DADOS_INCOMPLETOS',
        mensagem: 'Token de recuperação e nova senha são obrigatórios.',
      });
    }

    try {
      const resultado = await AuthService.redefinirSenhaComToken(pool, { token, novaSenha });
      return reply.send(resultado);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao redefinir senha';
      return reply.status(400).send({
        sucesso: false,
        erro: 'REDEFINICAO_FALHOU',
        mensagem: msg,
      });
    }
  });

  /**
   * GET /api/auth/me
   * Retorna os dados do usuário autenticado no token atual.
   */
  fastify.get('/api/auth/me', {
    preHandler: [autenticarRequisicao],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    return reply.send({
      sucesso: true,
      usuario: request.usuario,
      tenant: request.tenant || null,
    });
  });
}
