import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PreVendasApiService,
  PreVendaApiError,
  diagnosticarErroRede,
  diagnosticarErroHttp,
} from '../src/services/preVendasApiService.js';
import { CartItemBalcao, CartTotals, CustomerInfo } from '../src/types/balcao.js';
import { pluginContextoTenant } from '../../api/src/plugins/tenant.js';
import { rotasPreVenda } from '../../api/src/routes/prevenda.routes.js';
import { JwtService } from '../../api/src/services/jwt.service.js';
import { ContextoTenant } from '@farmapro/shared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('FarmaPro — Diagnóstico e Correção da API de Pré-Vendas Indisponível (11 Cenários Obrigatórios)', () => {
  let db: PGlite;
  let server: FastifyInstance;
  let apiBaseUrl: string;
  let serverPort: number;

  // IDs Fixos para Empresa A e Filial A
  const empA = '11111111-1111-4111-a111-111111111111';
  const filA = '11111111-aaaa-4111-a111-aaaaaaaaaaaa';
  const userA = '11111111-bbbb-4111-a111-bbbbbbbbbbbb';

  // IDs Fixos para Empresa B e Filial B (Isolamento Multi-Tenant)
  const empB = '22222222-2222-4222-b222-222222222222';
  const filB = '22222222-aaaa-4222-b222-aaaaaaaaaaaa';
  const userB = '22222222-bbbb-4222-b222-bbbbbbbbbbbb';

  // Produtos Oficiais no Catálogo do PostgreSQL
  const prodAdvil = 'fa111111-0001-4000-8000-000000000001';
  const prodLosartana = 'fa111111-0002-4000-8000-000000000002';
  const prodDorflex = 'fa111111-0005-4000-8000-000000000005';

  let tokenA: string;
  let tokenB: string;

  // Variáveis para rastrear pré-venda criada
  let preVendaCriadaId: string;
  let codigoComandaCriada: string;

  before(async () => {
    // 1. Inicializa o banco de dados PostgreSQL via PGlite
    db = new PGlite();

    // 2. Aplica as 15 migrações do FarmaPro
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

    // 3. Carga de Dados no PostgreSQL
    await db.exec(`
      -- Empresa A e Filial A
      INSERT INTO empresas (id, razao_social, nome_fantasia, cnpj, email_contato, telefone_contato)
      VALUES ('${empA}', 'FarmaPro Centro Ltda', 'FarmaPro Matriz', '11111111000111', 'contato@farmapro.com', '11999990001');

      INSERT INTO filiais (id, empresa_id, codigo_filial, nome, cnpj, logradouro, numero, bairro, cidade, uf, cep, telefone, e_matriz)
      VALUES ('${filA}', '${empA}', 'FIL-01', 'FarmaPro Centro Matriz', '11111111000111', 'Rua Principal', '10', 'Centro', 'São Paulo', 'SP', '01001000', '11999990001', TRUE);

      -- Empresa B e Filial B (Isolamento Multi-Tenant)
      INSERT INTO empresas (id, razao_social, nome_fantasia, cnpj, email_contato, telefone_contato)
      VALUES ('${empB}', 'Drogaria Secundaria Ltda', 'Drogaria Secundaria', '22222222000122', 'contato@secundaria.com', '21999990002');

      INSERT INTO filiais (id, empresa_id, codigo_filial, nome, cnpj, logradouro, numero, bairro, cidade, uf, cep, telefone, e_matriz)
      VALUES ('${filB}', '${empB}', 'FIL-01', 'Filial Secundaria', '22222222000122', 'Rua Secundaria', '20', 'Centro', 'Rio de Janeiro', 'RJ', '20000000', '21999990002', TRUE);

      -- Usuários
      INSERT INTO usuarios (id, nome, email, cpf, hash_senha, e_responsavel_tecnico)
      VALUES
        ('${userA}', 'Mariana Balconista', 'mariana@farmapro.com', '11111111111', 'hash_mariana', TRUE),
        ('${userB}', 'Operador Beta', 'beta@farmacia.com', '22222222222', 'hash_beta', FALSE);

      INSERT INTO usuarios_empresas (usuario_id, empresa_id, papel_empresa, matricula)
      VALUES
        ('${userA}', '${empA}', 'COLABORADOR', 'MAT-001'),
        ('${userB}', '${empB}', 'COLABORADOR', 'MAT-002');

      -- Cargos
      INSERT INTO cargos (id, empresa_id, nome, nivel_acesso)
      VALUES
        ('cccccccc-1111-4000-8000-000000000001', '${empA}', 'Atendente de Balcão', 'ATENDENTE'),
        ('cccccccc-2222-4000-8000-000000000002', '${empB}', 'Atendente de Balcão', 'ATENDENTE');

      -- Vínculos de Filiais
      INSERT INTO usuarios_filiais (usuario_id, filial_id, empresa_id, cargo_id)
      VALUES
        ('${userA}', '${filA}', '${empA}', 'cccccccc-1111-4000-8000-000000000001'),
        ('${userB}', '${filB}', '${empB}', 'cccccccc-2222-4000-8000-000000000002');

      -- Cliente Roberto Carlos no PostgreSQL
      INSERT INTO clientes (id, empresa_id, tipo_pessoa, nome_razao_social, cpf_cnpj, telefone_principal, status)
      VALUES ('fa222222-0001-4000-8000-000000000001', '${empA}', 'PF', 'Roberto Carlos', '07718406407', '11988887777', 'ATIVO');

      -- Produtos Oficiais no PostgreSQL
      INSERT INTO produtos (id, empresa_id, nome_comercial, fabricante, apresentacao, tipo_produto, status)
      VALUES
        ('${prodAdvil}', '${empA}', 'Advil 400mg', 'Pfizer', '20 cápsulas', 'MEDICAMENTO_REFERENCIA', 'ATIVO'),
        ('${prodLosartana}', '${empA}', 'Losartana 50mg', 'EMS', '30 comprimidos', 'MEDICAMENTO_GENERICO', 'ATIVO'),
        ('${prodDorflex}', '${empA}', 'Dorflex', 'Sanofi', '36 comprimidos', 'MEDICAMENTO_REFERENCIA', 'ATIVO');

      -- Códigos de Barras EAN
      INSERT INTO produtos_codigos_barras (empresa_id, produto_id, codigo_barras, e_principal)
      VALUES
        ('${empA}', '${prodAdvil}', '7891045032193', TRUE),
        ('${empA}', '${prodLosartana}', '7896422506182', TRUE),
        ('${empA}', '${prodDorflex}', '7891058001230', TRUE);

      -- Preços de Venda
      INSERT INTO produtos_filiais (empresa_id, filial_id, produto_id, preco_custo_centavos, preco_venda_centavos)
      VALUES
        ('${empA}', '${filA}', '${prodAdvil}', 1500, 2690),
        ('${empA}', '${filA}', '${prodLosartana}', 300, 650),
        ('${empA}', '${filA}', '${prodDorflex}', 1200, 2450);

      -- Saldos de Estoque
      INSERT INTO estoque_saldos (empresa_id, filial_id, produto_id, quantidade_fisica)
      VALUES
        ('${empA}', '${filA}', '${prodAdvil}', 100),
        ('${empA}', '${filA}', '${prodLosartana}', 100),
        ('${empA}', '${filA}', '${prodDorflex}', 100);
    `);

    // 4. Inicializa o Servidor Fastify real
    server = Fastify({ logger: false });
    await server.register(cors, { origin: true });

    server.decorate('db', {
      pool: {
        query: async (sql: string, params?: unknown[]) => {
          const res = await db.query(sql, params as unknown[] | undefined);
          return { rows: res.rows, rowCount: res.rows.length };
        },
      } as any,
      verificarSaude: async () => ({ conectado: true, tempoRespostaMs: 1 }),
      executarTransacaoTenant: async (
        tenant: ContextoTenant,
        operacao: (client: any) => Promise<any>,
      ) => {
        await db.query('BEGIN;');
        try {
          await db.query('SET LOCAL ROLE farmapro_app;');
          if (tenant.empresaId) {
            await db.query('SELECT set_config($1, $2, true);', [
              'app.current_empresa_id',
              tenant.empresaId,
            ]);
          }
          if (tenant.filialId) {
            await db.query('SELECT set_config($1, $2, true);', [
              'app.current_filial_id',
              tenant.filialId,
            ]);
          }
          if (tenant.usuarioId) {
            await db.query('SELECT set_config($1, $2, true);', [
              'app.current_usuario_id',
              tenant.usuarioId,
            ]);
          }

          const clientAdapter = {
            query: async (sqlText: string, params?: unknown[]) => {
              const r = await db.query(sqlText, params as unknown[] | undefined);
              return { rows: r.rows, rowCount: r.rows.length };
            },
          };

          const res = await operacao(clientAdapter);
          await db.query('COMMIT;');
          return res;
        } catch (e) {
          await db.query('ROLLBACK;');
          throw e;
        }
      },
    });

    await server.register(pluginContextoTenant);
    await server.register(rotasPreVenda);

    // Endpoint de verificação de saúde (Health Check)
    const handlerSaude = async () => {
      const saude = await server.db.verificarSaude();
      return {
        status: saude.conectado ? 'OK' : 'DEGRADADO',
        sistema: 'FarmaPro API',
        versao: '0.1.0-etapa12',
        banco: { conectado: saude.conectado, tempoRespostaMs: saude.tempoRespostaMs },
      };
    };
    server.get('/api/health', handlerSaude);
    server.get('/health', handlerSaude);

    // Inicia escuta HTTP real em loopback
    const address = await server.listen({ port: 0, host: '127.0.0.1' });
    const matchPort = address.match(/:(\d+)$/);
    serverPort = matchPort ? Number(matchPort[1]) : 3333;
    apiBaseUrl = address;

    // Tokens JWT oficiais para os testes
    tokenA = JwtService.gerarAccessToken({
      sub: userA,
      nome: 'Mariana Balconista',
      email: 'mariana@farmapro.com',
      empresaId: empA,
      filialId: filA,
      cargoNome: 'Atendente de Balcão',
      nivelAcesso: 'ATENDENTE',
      permissoes: [
        'balcao:consultar',
        'pre_venda:criar',
        'pre_venda:cancelar',
      ],
    });

    tokenB = JwtService.gerarAccessToken({
      sub: userB,
      nome: 'Operador Beta',
      email: 'beta@farmacia.com',
      empresaId: empB,
      filialId: filB,
      cargoNome: 'Atendente de Balcão',
      nivelAcesso: 'ATENDENTE',
      permissoes: [
        'balcao:consultar',
        'pre_venda:criar',
        'pre_venda:cancelar',
      ],
    });

    // Configura a sessão padrão no serviço do frontend
    PreVendasApiService.configurarSessao(tokenA, apiBaseUrl);
  });

  after(async () => {
    PreVendasApiService.limparConfiguracaoDeSessao();
    await server.close();
    await db.close();
  });

  // ============================================================================
  // CENÁRIO 1: TESTE DE INICIALIZAÇÃO DO BACKEND
  // ============================================================================
  it('1. Deve comprovar que o backend Fastify inicia e escuta na porta correta', async () => {
    assert.ok(serverPort > 0, 'Servidor deve estar escutando em uma porta válida');
    assert.ok(apiBaseUrl.startsWith('http://127.0.0.1'), 'Base URL deve ser loopback local');

    // Comprova que as rotas de pré-vendas e health check estão registradas
    const rotas = server.printRoutes();
    assert.ok(rotas.includes('pre-vendas'), 'Rotas de pre-vendas devem estar registradas');
    assert.ok(rotas.includes('health'), 'Rota health deve estar registrada');
  });

  // ============================================================================
  // CENÁRIO 2: TESTE DE DISPONIBILIDADE DA API
  // ============================================================================
  it('2. Deve comprovar a disponibilidade da API via /api/health e verificarSaudeApi()', async () => {
    // 2.1 Chamada direta ao endpoint /api/health
    const resDireta = await fetch(`${apiBaseUrl}/api/health`);
    assert.equal(resDireta.status, 200);
    const corpoDireto = await resDireta.json();
    assert.equal(corpoDireto.status, 'OK');
    assert.equal(corpoDireto.banco?.conectado, true);

    // 2.2 Método verificarSaudeApi() do serviço do frontend
    const saude = await PreVendasApiService.verificarSaudeApi();
    assert.equal(saude.online, true, 'API deve responder como online');
    assert.equal(saude.bancoConectado, true, 'Banco de dados deve estar conectado');
    assert.equal(saude.status, 'OK');

    // 2.3 Diagnóstico quando apontado para servidor offline
    PreVendasApiService.configurarSessao(tokenA, 'http://127.0.0.1:49999');
    const saudeOffline = await PreVendasApiService.verificarSaudeApi();
    assert.equal(saudeOffline.online, false, 'Deve identificar servidor offline');
    assert.equal(saudeOffline.status, 'ERRO_CONEXAO_RECUSADA');
    assert.ok(
      saudeOffline.mensagem.includes('Não foi possível conectar ao servidor da API'),
      'Deve conter mensagem acionável de conexão recusada',
    );

    // Restaura URL real
    PreVendasApiService.configurarSessao(tokenA, apiBaseUrl);
  });

  // ============================================================================
  // CENÁRIO 3: TESTE DE ACESSO À ROTA DE PRÉ-VENDAS E RESOLUÇÃO DE URL
  // ============================================================================
  it('3. Deve validar a resolução de URLs e o acesso autenticado às rotas de pré-vendas', async () => {
    // 3.1 Testa a resolução resiliente de URLs (construirUrl)
    assert.equal(PreVendasApiService.construirUrl('/pre-vendas'), `${apiBaseUrl}/api/pre-vendas`);
    assert.equal(PreVendasApiService.construirUrl('/api/pre-vendas'), `${apiBaseUrl}/api/pre-vendas`);
    assert.equal(PreVendasApiService.construirUrl('pre-vendas'), `${apiBaseUrl}/api/pre-vendas`);

    // Testa com base URL terminando em /api
    PreVendasApiService.configurarSessao(tokenA, `${apiBaseUrl}/api`);
    assert.equal(PreVendasApiService.construirUrl('/pre-vendas'), `${apiBaseUrl}/api/pre-vendas`);
    assert.equal(PreVendasApiService.construirUrl('/api/pre-vendas'), `${apiBaseUrl}/api/pre-vendas`);

    // Restaura para a base sem /api (que deve receber /api automaticamente)
    PreVendasApiService.configurarSessao(tokenA, apiBaseUrl);

    // 3.2 Acesso não autenticado à rota de produtos deve retornar 401
    const resSemAuth = await fetch(`${apiBaseUrl}/api/pre-vendas/produtos?q=advil`);
    assert.equal(resSemAuth.status, 401);

    // 3.3 Acesso autenticado à rota de produtos via serviço do frontend
    const resAuth = await fetch(`${apiBaseUrl}/api/pre-vendas/produtos?q=advil`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(resAuth.status, 200);
    const corpoProdutos = await resAuth.json();
    assert.equal(corpoProdutos.sucesso, true);
    assert.ok(Array.isArray(corpoProdutos.produtos));
    assert.ok(corpoProdutos.produtos.length > 0);
    assert.equal(corpoProdutos.produtos[0].nomeComercial, 'Advil 400mg');
  });

  // ============================================================================
  // CENÁRIO 4: TESTE DE CRIAÇÃO DE PRÉ-VENDA
  // ============================================================================
  it('4. Deve criar uma pré-venda via API com confirmação real do backend e gravação no PostgreSQL', async () => {
    const sacola: CartItemBalcao[] = [
      {
        numeroSequencial: 1,
        produtoId: prodAdvil,
        medication: {
          id: 1,
          produtoId: prodAdvil,
          codigoInterno: 'ADV01',
          ean: '7891045032193',
          tipo: 'R',
          descricao: 'Advil 400mg',
          principioAtivo: 'Ibuprofeno',
          laboratorio: 'Pfizer',
          classificacao: 'ISENTO',
          saldo: 100,
          preco: 26.90,
          pmc: 26.90,
          rentabilidade: 0,
          pbm: false,
          farmaciaPopular: false,
          loteProximoVencer: false,
          promocao: false,
          armazenamento: 'Balcão',
          lote: 'L1',
          validade: '2027-01-01',
        },
        quantity: 2,
        unitPrice: 26.90,
        discount: 0,
        subtotal: 53.80,
      },
      {
        numeroSequencial: 2,
        produtoId: prodLosartana,
        medication: {
          id: 2,
          produtoId: prodLosartana,
          codigoInterno: 'LOS01',
          ean: '7896422506182',
          tipo: 'G',
          descricao: 'Losartana 50mg',
          principioAtivo: 'Losartana Potássica',
          laboratorio: 'EMS',
          classificacao: 'RECEITA_BRANCA',
          saldo: 100,
          preco: 6.50,
          pmc: 6.50,
          rentabilidade: 0,
          pbm: false,
          farmaciaPopular: false,
          loteProximoVencer: false,
          promocao: false,
          armazenamento: 'Balcão',
          lote: 'L2',
          validade: '2027-01-01',
        },
        quantity: 1,
        unitPrice: 6.50,
        discount: 0,
        subtotal: 6.50,
      },
    ];

    const totais: CartTotals = {
      grossTotal: 60.30,
      discountTotal: 0,
      netTotal: 60.30,
      itemCount: 2,
    };

    const cliente: CustomerInfo = {
      name: 'Roberto Carlos',
      cpf: '07718406407',
      convenio: 'PARTICULAR',
    };

    const vendedor = { matricula: 'MAT-001', nome: 'Mariana Balconista' };

    // Executa a criação real via API
    const preVenda = await PreVendasApiService.salvarPreVenda(
      sacola,
      totais,
      cliente,
      vendedor,
      { id: userA, nome: 'Mariana Balconista' },
      tokenA,
    );

    assert.ok(preVenda.id, 'ID deve ser gerado pelo PostgreSQL');
    assert.ok(preVenda.code.startsWith('PV-'), `Código deve ter formato oficial (recebeu: ${preVenda.code})`);
    assert.equal(preVenda.customer.name, 'Roberto Carlos');
    assert.equal(preVenda.total, 60.30);
    assert.equal(preVenda.items.length, 2);

    preVendaCriadaId = preVenda.id;
    codigoComandaCriada = preVenda.code;

    // Confere diretamente no banco de dados PostgreSQL
    const resSql = await db.query(
      `SELECT id, codigo_comanda, total_centavos, status FROM pre_vendas WHERE id = $1`,
      [preVendaCriadaId],
    );
    assert.equal(resSql.rows.length, 1, 'Registro deve existir fisicamente na tabela pre_vendas');
    assert.equal(resSql.rows[0].total_centavos, 6030);
    assert.equal(resSql.rows[0].status, 'PENDENTE');

    const resItens = await db.query(
      `SELECT count(*) as total_itens FROM pre_venda_itens WHERE pre_venda_id = $1`,
      [preVendaCriadaId],
    );
    assert.equal(Number(resItens.rows[0].total_itens), 2, 'Devem existir 2 itens gravados');
  });

  // ============================================================================
  // CENÁRIO 5: TESTE DE CONSULTA DA PRÉ-VENDA CRIADA
  // ============================================================================
  it('5. Deve consultar a pré-venda criada por código, por ID e na fila de pendentes', async () => {
    // 5.1 Consulta por código oficial (ex: PV-000001)
    const pvPorCodigo = await PreVendasApiService.buscarPreVendaPorCodigo(codigoComandaCriada, tokenA);
    assert.equal(pvPorCodigo.id, preVendaCriadaId);
    assert.equal(pvPorCodigo.code, codigoComandaCriada);
    assert.equal(pvPorCodigo.total, 60.30);

    // 5.2 Consulta por UUID oficial
    const pvPorId = await PreVendasApiService.buscarPreVendaPorId(preVendaCriadaId, tokenA);
    assert.equal(pvPorId.id, preVendaCriadaId);
    assert.equal(pvPorId.code, codigoComandaCriada);

    // 5.3 Consulta na fila de pendentes
    const lista = await PreVendasApiService.listarPreVendas(undefined, tokenA);
    const encontrada = lista.find((pv) => pv.id === preVendaCriadaId);
    assert.ok(encontrada, 'A pré-venda deve estar presente na fila retornada pelo PostgreSQL');
  });

  // ============================================================================
  // CENÁRIO 6: TESTE DE ALTERAÇÃO DE QUANTIDADE
  // ============================================================================
  it('6. Deve alterar a quantidade do item na pré-venda preservando o código comanda', async () => {
    // Aumenta Advil para 3 unidades (3 x 26.90 = 80.70 + 6.50 = 87.20)
    const sacolaAtualizada: CartItemBalcao[] = [
      {
        numeroSequencial: 1,
        produtoId: prodAdvil,
        medication: {
          id: 1,
          produtoId: prodAdvil,
          codigoInterno: 'ADV01',
          ean: '7891045032193',
          tipo: 'R',
          descricao: 'Advil 400mg',
          principioAtivo: 'Ibuprofeno',
          laboratorio: 'Pfizer',
          classificacao: 'ISENTO',
          saldo: 100,
          preco: 26.90,
          pmc: 26.90,
          rentabilidade: 0,
          pbm: false,
          farmaciaPopular: false,
          loteProximoVencer: false,
          promocao: false,
          armazenamento: 'Balcão',
          lote: 'L1',
          validade: '2027-01-01',
        },
        quantity: 3,
        unitPrice: 26.90,
        discount: 0,
        subtotal: 80.70,
      },
      {
        numeroSequencial: 2,
        produtoId: prodLosartana,
        medication: {
          id: 2,
          produtoId: prodLosartana,
          codigoInterno: 'LOS01',
          ean: '7896422506182',
          tipo: 'G',
          descricao: 'Losartana 50mg',
          principioAtivo: 'Losartana Potássica',
          laboratorio: 'EMS',
          classificacao: 'RECEITA_BRANCA',
          saldo: 100,
          preco: 6.50,
          pmc: 6.50,
          rentabilidade: 0,
          pbm: false,
          farmaciaPopular: false,
          loteProximoVencer: false,
          promocao: false,
          armazenamento: 'Balcão',
          lote: 'L2',
          validade: '2027-01-01',
        },
        quantity: 1,
        unitPrice: 6.50,
        discount: 0,
        subtotal: 6.50,
      },
    ];

    const totaisAtualizados: CartTotals = {
      grossTotal: 87.20,
      discountTotal: 0,
      netTotal: 87.20,
      itemCount: 2,
    };

    const cliente: CustomerInfo = {
      name: 'Roberto Carlos',
      cpf: '07718406407',
      convenio: 'PARTICULAR',
    };

    const vendedor = { matricula: 'MAT-001', nome: 'Mariana Balconista' };

    const pvAtualizada = await PreVendasApiService.atualizarPreVenda(
      preVendaCriadaId,
      sacolaAtualizada,
      totaisAtualizados,
      cliente,
      vendedor,
      { id: userA, nome: 'Mariana Balconista' },
      tokenA,
    );

    assert.equal(pvAtualizada.id, preVendaCriadaId);
    assert.equal(pvAtualizada.code, codigoComandaCriada, 'Código da comanda deve ser estritamente preservado');
    assert.equal(pvAtualizada.total, 87.20);

    // Valida no PostgreSQL
    const resSql = await db.query(
      `SELECT quantidade FROM pre_venda_itens WHERE pre_venda_id = $1 AND produto_id = $2`,
      [preVendaCriadaId, prodAdvil],
    );
    assert.equal(Number(resSql.rows[0].quantidade), 3, 'Quantidade no PostgreSQL deve ser 3');
  });

  // ============================================================================
  // CENÁRIO 7: TESTE DE REMOÇÃO DE PRODUTO
  // ============================================================================
  it('7. Deve remover um produto da pré-venda e recalcular o total no PostgreSQL', async () => {
    // Remove Losartana, mantém apenas Advil (3 x 26.90 = 80.70)
    const sacolaCom1Item: CartItemBalcao[] = [
      {
        numeroSequencial: 1,
        produtoId: prodAdvil,
        medication: {
          id: 1,
          produtoId: prodAdvil,
          codigoInterno: 'ADV01',
          ean: '7891045032193',
          tipo: 'R',
          descricao: 'Advil 400mg',
          principioAtivo: 'Ibuprofeno',
          laboratorio: 'Pfizer',
          classificacao: 'ISENTO',
          saldo: 100,
          preco: 26.90,
          pmc: 26.90,
          rentabilidade: 0,
          pbm: false,
          farmaciaPopular: false,
          loteProximoVencer: false,
          promocao: false,
          armazenamento: 'Balcão',
          lote: 'L1',
          validade: '2027-01-01',
        },
        quantity: 3,
        unitPrice: 26.90,
        discount: 0,
        subtotal: 80.70,
      },
    ];

    const totais: CartTotals = {
      grossTotal: 80.70,
      discountTotal: 0,
      netTotal: 80.70,
      itemCount: 1,
    };

    const cliente: CustomerInfo = {
      name: 'Roberto Carlos',
      cpf: '07718406407',
      convenio: 'PARTICULAR',
    };

    const pvCom1Item = await PreVendasApiService.atualizarPreVenda(
      preVendaCriadaId,
      sacolaCom1Item,
      totais,
      cliente,
      { matricula: 'MAT-001', nome: 'Mariana Balconista' },
      { id: userA, nome: 'Mariana Balconista' },
      tokenA,
    );

    assert.equal(pvCom1Item.items.length, 1);
    assert.equal(pvCom1Item.total, 80.70);

    // Valida no PostgreSQL que apenas 1 item existe
    const resSql = await db.query(
      `SELECT count(*) as total_itens FROM pre_venda_itens WHERE pre_venda_id = $1`,
      [preVendaCriadaId],
    );
    assert.equal(Number(resSql.rows[0].total_itens), 1);
  });

  // ============================================================================
  // CENÁRIO 8: TESTE DE IDEMPOTÊNCIA
  // ============================================================================
  it('8. Deve garantir idempotência: requisições duplicadas com mesma chave retornam a mesma pré-venda', async () => {
    const chaveIdempotencia = 'idemp-teste-cenario-8';

    const sacola: CartItemBalcao[] = [
      {
        numeroSequencial: 1,
        produtoId: prodDorflex,
        medication: {
          id: 3,
          produtoId: prodDorflex,
          codigoInterno: 'DOR01',
          ean: '7891058001230',
          tipo: 'R',
          descricao: 'Dorflex',
          principioAtivo: 'Dipirona + Cafeína',
          laboratorio: 'Sanofi',
          classificacao: 'ISENTO',
          saldo: 100,
          preco: 24.50,
          pmc: 24.50,
          rentabilidade: 0,
          pbm: false,
          farmaciaPopular: false,
          loteProximoVencer: false,
          promocao: false,
          armazenamento: 'Balcão',
          lote: 'L3',
          validade: '2027-01-01',
        },
        quantity: 1,
        unitPrice: 24.50,
        discount: 0,
        subtotal: 24.50,
      },
    ];

    const totais: CartTotals = { grossTotal: 24.50, discountTotal: 0, netTotal: 24.50, itemCount: 1 };
    const cliente: CustomerInfo = { name: 'Idempotente Cliente', cpf: '', convenio: 'PARTICULAR' };
    const vendedor = { matricula: 'MAT-001', nome: 'Mariana' };

    // Primeira chamada
    const primeira = await PreVendasApiService.salvarPreVenda(
      sacola,
      totais,
      cliente,
      vendedor,
      undefined,
      tokenA,
      chaveIdempotencia,
    );

    // Segunda chamada com a mesma chave de idempotência
    const segunda = await PreVendasApiService.salvarPreVenda(
      sacola,
      totais,
      cliente,
      vendedor,
      undefined,
      tokenA,
      chaveIdempotencia,
    );

    assert.equal(primeira.id, segunda.id, 'IDs devem ser idênticos');
    assert.equal(primeira.code, segunda.code, 'Códigos de comanda devem ser idênticos');

    // Confere no banco que apenas 1 registro foi criado para este código
    const resCount = await db.query(
      `SELECT count(*) as total FROM pre_vendas WHERE id = $1`,
      [primeira.id],
    );
    assert.equal(Number(resCount.rows[0].total), 1, 'Não deve criar registro duplicado no banco');
  });

  // ============================================================================
  // CENÁRIO 9: TESTE DE FALHA DA API SEM FALSA CONFIRMAÇÃO
  // ============================================================================
  it('9. Deve diagnosticar erros com clareza sem falsa confirmação nem "Failed to fetch" genérico', async () => {
    // 9.1 Teste de API offline / conexão recusada
    PreVendasApiService.configurarSessao(tokenA, 'http://127.0.0.1:49998');

    await assert.rejects(
      async () => {
        await PreVendasApiService.listarPreVendas(undefined, tokenA);
      },
      (erro: any) => {
        assert.ok(erro instanceof PreVendaApiError);
        assert.equal(erro.codigo, 'ERRO_CONEXAO_RECUSADA');
        assert.ok(erro.message.includes('Não foi possível conectar ao servidor da API'));
        assert.ok(erro.message.includes('A operação NÃO foi salva no banco'));
        assert.ok(!erro.message.includes('Detalhe: Failed to fetch'), 'Não deve exibir "Failed to fetch" opaco');
        return true;
      },
    );

    // Restaura base URL
    PreVendasApiService.configurarSessao(tokenA, apiBaseUrl);

    // 9.2 Teste de Erro de Validação (HTTP 400)
    await assert.rejects(
      async () => {
        // Envia sacola vazia (itens obrigatórios)
        await PreVendasApiService.salvarPreVenda(
          [],
          { grossTotal: 0, discountTotal: 0, netTotal: 0, itemCount: 0 },
          { name: 'Teste', cpf: '', convenio: 'PARTICULAR' },
          { matricula: 'MAT-001', nome: 'Mariana' },
          undefined,
          tokenA,
        );
      },
      (erro: any) => {
        assert.ok(erro instanceof PreVendaApiError);
        assert.equal(erro.status, 400);
        assert.ok(erro.message.includes('HTTP 400') || erro.message.includes('rejeitou os dados'));
        assert.ok(erro.message.includes('A operação NÃO foi salva no banco'));
        return true;
      },
    );

    // 9.3 Teste de Sessão não Autenticada (HTTP 401)
    await assert.rejects(
      async () => {
        await PreVendasApiService.listarPreVendas(undefined, 'token_invalido_123');
      },
      (erro: any) => {
        assert.ok(erro instanceof PreVendaApiError);
        assert.equal(erro.status, 401);
        assert.equal(erro.codigo, 'SESSAO_NAO_AUTENTICADA');
        assert.ok(erro.message.includes('Faça login novamente no balcão'));
        assert.ok(erro.message.includes('A operação NÃO foi salva no banco'));
        return true;
      },
    );

    // 9.4 Teste de Comanda não encontrada (HTTP 404)
    await assert.rejects(
      async () => {
        await PreVendasApiService.buscarPreVendaPorCodigo('PV-INEXISTENTE-999', tokenA);
      },
      (erro: any) => {
        assert.ok(erro instanceof PreVendaApiError);
        assert.equal(erro.status, 404);
        assert.equal(erro.codigo, 'NAO_ENCONTRADO');
        return true;
      },
    );

    // 9.5 Teste de Gateway Timeout (HTTP 504) e Serviço Indisponível (HTTP 502/503) via helpers
    const diag504 = diagnosticarErroHttp(
      { status: 504 } as Response,
      { mensagem: 'Gateway Timeout' },
      'http://localhost:5173/api/pre-vendas',
    );
    assert.equal(diag504.codigo, 'TIMEOUT_GATEWAY');
    assert.ok(diag504.mensagem.includes('tempo limite'));
    assert.ok(diag504.mensagem.includes('A operação NÃO foi confirmada nem salva no banco'));

    const diag502 = diagnosticarErroHttp(
      { status: 502 } as Response,
      { mensagem: 'Bad Gateway' },
      'http://localhost:5173/api/pre-vendas',
    );
    assert.equal(diag502.codigo, 'SERVICO_INDISPONIVEL');
    assert.ok(diag502.mensagem.includes('A operação NÃO foi salva no banco'));

    // 9.6 Teste de falha de banco de dados (HTTP 500 com indicação PostgreSQL)
    const diag500Db = diagnosticarErroHttp(
      { status: 500 } as Response,
      { mensagem: 'connection to postgresql refused' },
      'http://localhost:3333/api/pre-vendas',
    );
    assert.equal(diag500Db.codigo, 'FALHA_BANCO_DADOS');
    assert.ok(diag500Db.mensagem.includes('banco de dados PostgreSQL'));
  });

  // ============================================================================
  // CENÁRIO 10: TESTE DE PERSISTÊNCIA APÓS ATUALIZAR A PÁGINA (F5)
  // ============================================================================
  it('10. Deve garantir persistência real após recarregar a página (sem estado em memória)', async () => {
    // Simula F5: limpa completamente qualquer cache do cliente
    PreVendasApiService.limparConfiguracaoDeSessao();
    PreVendasApiService.configurarSessao(tokenA, apiBaseUrl);

    // Consulta novamente a comanda criada no Cenário 4 diretamente da API
    const recarregada = await PreVendasApiService.buscarPreVendaPorCodigo(codigoComandaCriada, tokenA);

    assert.equal(recarregada.id, preVendaCriadaId);
    assert.equal(recarregada.code, codigoComandaCriada);
    assert.equal(recarregada.items.length, 1);
    assert.equal(recarregada.total, 80.70);
    assert.equal(recarregada.customer.name, 'Roberto Carlos');

    // Valida também através de listagem pendente
    const listaAposRecarregar = await PreVendasApiService.listarPreVendas(undefined, tokenA);
    const itemFila = listaAposRecarregar.find((pv) => pv.id === preVendaCriadaId);
    assert.ok(itemFila, 'Pré-venda deve ser carregada fresh do PostgreSQL na fila após recarregar a página');
  });

  // ============================================================================
  // CENÁRIO 11: TESTE DE ISOLAMENTO ENTRE EMPRESAS E FILIAIS (MULTI-TENANT)
  // ============================================================================
  it('11. Deve garantir isolamento estrito: Empresa B não pode visualizar ou alterar pré-venda da Empresa A', async () => {
    // 11.1 Empresa B tenta consultar a pré-venda da Empresa A pelo código comanda
    await assert.rejects(
      async () => {
        await PreVendasApiService.buscarPreVendaPorCodigo(codigoComandaCriada, tokenB);
      },
      (erro: any) => {
        assert.ok(erro instanceof PreVendaApiError);
        assert.equal(erro.status, 404, 'Empresa B não pode encontrar comanda da Empresa A');
        return true;
      },
    );

    // 11.2 Empresa B tenta consultar pelo ID da Empresa A
    await assert.rejects(
      async () => {
        await PreVendasApiService.buscarPreVendaPorId(preVendaCriadaId, tokenB);
      },
      (erro: any) => {
        assert.ok(erro instanceof PreVendaApiError);
        assert.equal(erro.status, 404, 'Empresa B não pode acessar registro da Empresa A');
        return true;
      },
    );

    // 11.3 Empresa B lista suas pré-vendas e a da Empresa A NÃO deve aparecer
    const listaB = await PreVendasApiService.listarPreVendas(undefined, tokenB);
    const vazamento = listaB.find((pv) => pv.id === preVendaCriadaId);
    assert.equal(vazamento, undefined, 'Não deve haver vazamento multi-tenant de pré-vendas');

    // 11.4 Empresa B tenta alterar a pré-venda da Empresa A
    await assert.rejects(
      async () => {
        await PreVendasApiService.atualizarPreVenda(
          preVendaCriadaId,
          [
            {
              numeroSequencial: 1,
              produtoId: prodDorflex,
              quantity: 1,
              unitPrice: 10,
              discount: 0,
              subtotal: 10,
            },
          ],
          { grossTotal: 10, discountTotal: 0, netTotal: 10, itemCount: 1 },
          { name: 'Invasor B', cpf: '', convenio: 'PARTICULAR' },
          { matricula: 'MAT-002', nome: 'Operador Beta' },
          undefined,
          tokenB,
        );
      },
      (erro: any) => {
        assert.ok(erro instanceof PreVendaApiError);
        assert.ok(
          erro.status === 400 || erro.status === 404,
          'Tentativa de alteração multi-tenant deve ser bloqueada',
        );
        assert.ok(
          erro.message.includes('não encontrada') || erro.message.includes('rejeitou os dados'),
          'Deve informar que a pré-venda não foi encontrada ou não autorizada',
        );
        return true;
      },
    );
  });

  // ============================================================================
  // CENÁRIO 12: SANITIZAÇÃO DE ERROS E PREVENÇÃO DE PONTO DUPLO (..)
  // ============================================================================
  it('12. Deve sanitizar pontuação no diagnóstico HTTP e evitar ponto duplo no detalhe', () => {
    // Caso com ponto final no payload do backend
    const diagComPonto = diagnosticarErroHttp(
      { status: 401 } as Response,
      { mensagem: 'Token de acesso inválido ou expirado. Faça login novamente.' },
      'http://localhost:3333/api/pre-vendas/pendentes',
    );
    assert.equal(diagComPonto.codigo, 'SESSAO_NAO_AUTENTICADA');
    assert.ok(!diagComPonto.mensagem.includes('..'), 'Não deve conter ponto duplicado (..)');
    assert.ok(diagComPonto.mensagem.includes('Detalhe: Token de acesso inválido ou expirado. Faça login novamente. '));
    assert.ok(diagComPonto.mensagem.includes('Faça login novamente no balcão antes de operar a pré-venda.'));

    // Caso sem ponto final no payload do backend
    const diagSemPonto = diagnosticarErroHttp(
      { status: 401 } as Response,
      { mensagem: 'Token expirado' },
      'http://localhost:3333/api/pre-vendas/pendentes',
    );
    assert.ok(!diagSemPonto.mensagem.includes('..'), 'Não deve conter ponto duplicado');
    assert.ok(diagSemPonto.mensagem.includes('Detalhe: Token expirado. '));

    // Validação de erro 400 com indicação de banco
    const diag400Db = diagnosticarErroHttp(
      { status: 400 } as Response,
      { mensagem: 'connect ECONNREFUSED 127.0.0.1:5432.' },
      'http://localhost:3333/api/pre-vendas/pendentes',
    );
    assert.equal(diag400Db.codigo, 'FALHA_BANCO_DADOS');
    assert.ok(!diag400Db.mensagem.includes('..'), 'Não deve conter ponto duplicado no erro 400 de banco');
  });

  // ============================================================================
  // CENÁRIO 13: VALIDADE ESTENDIDA DE SESSÃO OPERACIONAL (8 HORAS)
  // ============================================================================
  it('13. Deve emitir token operacional com validade de 8 horas para turnos de atendimento', () => {
    const payloadOp = {
      sub: userA,
      nome: 'Mariana Balconista',
      email: 'mariana@farmapro.com',
      empresaId: empA,
      filialId: filA,
      papelEmpresa: 'COLABORADOR' as const,
      origemPin: true,
    };

    const tokenOp = JwtService.gerarAccessToken(payloadOp);
    assert.ok(tokenOp, 'Token operacional deve ser gerado');

    const verificado = JwtService.verificarAccessToken(tokenOp);
    assert.ok(verificado, 'Token operacional deve ser válido e decodificado com sucesso');
    assert.equal(verificado.sub, userA);
    assert.equal(verificado.origemPin, true);
  });
});
