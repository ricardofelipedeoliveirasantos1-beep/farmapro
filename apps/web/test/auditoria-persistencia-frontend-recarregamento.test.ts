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
} from '../src/services/preVendasApiService.js';
import { CartItemBalcao, CartTotals, CustomerInfo } from '../src/types/balcao.js';
import { pluginContextoTenant } from '../../api/src/plugins/tenant.js';
import { rotasPreVenda } from '../../api/src/routes/prevenda.routes.js';
import { JwtService } from '../../api/src/services/jwt.service.js';
import { ContextoTenant } from '@farmapro/shared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('FarmaPro — Etapa 10: Auditoria Definitiva de Persistência Real do Frontend e Pré-Vendas (10 Cenários Oficiais)', () => {
  let db: PGlite;
  let server: FastifyInstance;
  let apiBaseUrl: string;

  // IDs Fixos para Empresa A e Filial A
  const empA = '11111111-1111-4111-a111-111111111111';
  const filA = '11111111-aaaa-4111-a111-aaaaaaaaaaaa';
  const userA = '11111111-bbbb-4111-a111-bbbbbbbbbbbb';

  // IDs Fixos para Empresa B (Isolamento Multi-Tenant)
  const empB = '22222222-2222-4222-b222-222222222222';
  const filB = '22222222-aaaa-4222-b222-aaaaaaaaaaaa';
  const userB = '22222222-bbbb-4222-b222-bbbbbbbbbbbb';

  // Produtos Oficiais no Catálogo do PostgreSQL
  const prodAdvil = 'fa111111-0001-4000-8000-000000000001';
  const prodLosartana = 'fa111111-0002-4000-8000-000000000002';
  const prodAmoxicilina = 'fa111111-0003-4000-8000-000000000003';
  const prodParacetamol = 'fa111111-0004-4000-8000-000000000004';
  const prodDorflex = 'fa111111-0005-4000-8000-000000000005';
  const prodVelamox = 'fa111111-0006-4000-8000-000000000006';
  const prodOmeprazol = 'fa111111-0007-4000-8000-000000000007';

  let tokenA: string;
  let tokenB: string;

  // Estado compartilhado entre os cenários
  let preVendaCriadaId: string;
  let codigoComandaCriada: string;

  before(async () => {
    // 1. Inicializa o banco de dados PostgreSQL de teste via PGlite
    db = new PGlite();

    // 2. Executa as 15 migrações oficiais do PostgreSQL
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

    // 3. Carga de dados essenciais no PostgreSQL
    await db.exec(`
      -- Empresa A e Filial A
      INSERT INTO empresas (id, razao_social, nome_fantasia, cnpj, email_contato, telefone_contato)
      VALUES ('${empA}', 'FarmaPro Matriz Ltda', 'FarmaPro Centro', '11111111000111', 'contato@farmapro.com', '11999990001');

      INSERT INTO filiais (id, empresa_id, codigo_filial, nome, cnpj, logradouro, numero, bairro, cidade, uf, cep, telefone, e_matriz)
      VALUES ('${filA}', '${empA}', 'FIL-01', 'FarmaPro Centro Matriz', '11111111000111', 'Rua Central', '100', 'Centro', 'São Paulo', 'SP', '01001000', '11999990001', TRUE);

      -- Empresa B e Filial B (Outro Tenant)
      INSERT INTO empresas (id, razao_social, nome_fantasia, cnpj, email_contato, telefone_contato)
      VALUES ('${empB}', 'Drogaria Beta Ltda', 'Drogaria Beta', '22222222000122', 'contato@beta.com', '21999990002');

      INSERT INTO filiais (id, empresa_id, codigo_filial, nome, cnpj, logradouro, numero, bairro, cidade, uf, cep, telefone, e_matriz)
      VALUES ('${filB}', '${empB}', 'FIL-01', 'Beta Filial Única', '22222222000122', 'Rua B', '200', 'Centro', 'Rio de Janeiro', 'RJ', '20000000', '21999990002', TRUE);

      -- Usuários
      INSERT INTO usuarios (id, nome, email, cpf, hash_senha, e_responsavel_tecnico)
      VALUES
        ('${userA}', 'Mariana Balconista', 'mariana@farmapro.com', '11111111111', 'hash_mariana', TRUE),
        ('${userB}', 'Vendedor Beta', 'beta@drogaria.com', '22222222222', 'hash_beta', FALSE);

      INSERT INTO usuarios_empresas (usuario_id, empresa_id, papel_empresa, matricula)
      VALUES
        ('${userA}', '${empA}', 'COLABORADOR', 'OP-001'),
        ('${userB}', '${empB}', 'COLABORADOR', 'OP-002');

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

      -- Produtos Oficiais do Catálogo no PostgreSQL
      INSERT INTO produtos (id, empresa_id, nome_comercial, fabricante, apresentacao, tipo_produto, status)
      VALUES
        ('${prodAdvil}', '${empA}', 'Advil 400mg', 'Pfizer', 'Cápsula Líquida 20 un', 'MEDICAMENTO_REFERENCIA', 'ATIVO'),
        ('${prodLosartana}', '${empA}', 'Losartana Potássica 50mg', 'EMS', '30 comprimidos', 'MEDICAMENTO_GENERICO', 'ATIVO'),
        ('${prodAmoxicilina}', '${empA}', 'Amoxicilina 500mg', 'Medley', '30 cápsulas', 'MEDICAMENTO_GENERICO', 'ATIVO'),
        ('${prodParacetamol}', '${empA}', 'Paracetamol 750mg', 'EMS', '20 comprimidos', 'MEDICAMENTO_GENERICO', 'ATIVO'),
        ('${prodDorflex}', '${empA}', 'Dorflex', 'Sanofi', '36 comprimidos', 'MEDICAMENTO_REFERENCIA', 'ATIVO'),
        ('${prodVelamox}', '${empA}', 'Velamox 1g', 'Aché', '14 comprimidos', 'MEDICAMENTO_REFERENCIA', 'ATIVO'),
        ('${prodOmeprazol}', '${empA}', 'Omeprazol 20mg', 'Eurofarma', '28 cápsulas', 'MEDICAMENTO_GENERICO', 'ATIVO');

      -- Códigos de Barras Oficiais (EANs)
      INSERT INTO produtos_codigos_barras (empresa_id, produto_id, codigo_barras, e_principal)
      VALUES
        ('${empA}', '${prodAdvil}', '7891045032193', TRUE),
        ('${empA}', '${prodLosartana}', '7896422506182', TRUE),
        ('${empA}', '${prodAmoxicilina}', '7891317440121', TRUE),
        ('${empA}', '${prodParacetamol}', '7896004708829', TRUE),
        ('${empA}', '${prodDorflex}', '7891058001209', TRUE),
        ('${empA}', '${prodVelamox}', '7896523214591', TRUE),
        ('${empA}', '${prodOmeprazol}', '7896523210007', TRUE);

      -- Preços de Venda nas Filiais (centavos inteiros)
      INSERT INTO produtos_filiais (empresa_id, filial_id, produto_id, preco_custo_centavos, preco_venda_centavos)
      VALUES
        ('${empA}', '${filA}', '${prodAdvil}', 1500, 2690),
        ('${empA}', '${filA}', '${prodLosartana}', 300, 650),
        ('${empA}', '${filA}', '${prodAmoxicilina}', 900, 1990),
        ('${empA}', '${filA}', '${prodParacetamol}', 400, 990),
        ('${empA}', '${filA}', '${prodDorflex}', 1200, 2450),
        ('${empA}', '${filA}', '${prodVelamox}', 1800, 3490),
        ('${empA}', '${filA}', '${prodOmeprazol}', 1000, 2200);

      -- Estoque Saldo
      INSERT INTO estoque_saldos (empresa_id, filial_id, produto_id, quantidade_fisica)
      VALUES
        ('${empA}', '${filA}', '${prodAdvil}', 100),
        ('${empA}', '${filA}', '${prodLosartana}', 100),
        ('${empA}', '${filA}', '${prodAmoxicilina}', 100),
        ('${empA}', '${filA}', '${prodParacetamol}', 100),
        ('${empA}', '${filA}', '${prodDorflex}', 100),
        ('${empA}', '${filA}', '${prodVelamox}', 100),
        ('${empA}', '${filA}', '${prodOmeprazol}', 100);
    `);

    // 4. Inicia o servidor Fastify de teste conectado ao PGlite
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

    const address = await server.listen({ port: 0, host: '127.0.0.1' });
    apiBaseUrl = `${address}/api`;

    // 5. Gera Tokens JWT válidos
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
        'pre_venda:consultar',
        'pre_venda:cancelar',
      ],
    });

    tokenB = JwtService.gerarAccessToken({
      sub: userB,
      nome: 'Vendedor Beta',
      email: 'beta@drogaria.com',
      empresaId: empB,
      filialId: filB,
      cargoNome: 'Atendente de Balcão',
      nivelAcesso: 'ATENDENTE',
      permissoes: [
        'balcao:consultar',
        'pre_venda:criar',
        'pre_venda:consultar',
        'pre_venda:cancelar',
      ],
    });

    // 6. Configura o Frontend PreVendasApiService com a URL real do servidor
    PreVendasApiService.configurarSessao(tokenA, apiBaseUrl);
  });

  after(async () => {
    PreVendasApiService.limparConfiguracaoDeSessao();
    await server.close();
    await db.close();
  });

  it('1. Criar pré-venda no frontend e confirmar gravação no banco', async () => {
    const sacola: CartItemBalcao[] = [
      {
        produtoId: prodAdvil,
        quantity: 2,
        unitPrice: 26.9,
        discount: 0,
        subtotal: 53.8,
        medication: {
          id: 1,
          produtoId: prodAdvil,
          descricao: 'Advil 400mg',
          ean: '7891045032193',
          preco: 26.9,
        } as any,
      },
      {
        produtoId: prodLosartana,
        quantity: 1,
        unitPrice: 6.5,
        discount: 0,
        subtotal: 6.5,
        medication: {
          id: 2,
          produtoId: prodLosartana,
          descricao: 'Losartana Potássica 50mg',
          ean: '7896422506182',
          preco: 6.5,
        } as any,
      },
      {
        produtoId: prodAmoxicilina,
        quantity: 3,
        unitPrice: 19.9,
        discount: 0,
        subtotal: 59.7,
        medication: {
          id: 3,
          produtoId: prodAmoxicilina,
          descricao: 'Amoxicilina 500mg',
          ean: '7891317440121',
          preco: 19.9,
        } as any,
      },
      {
        produtoId: prodParacetamol,
        quantity: 2,
        unitPrice: 9.9,
        discount: 0,
        subtotal: 19.8,
        medication: {
          id: 4,
          produtoId: prodParacetamol,
          descricao: 'Paracetamol 750mg',
          ean: '7896004708829',
          preco: 9.9,
        } as any,
      },
      {
        produtoId: prodDorflex,
        quantity: 4,
        unitPrice: 24.5,
        discount: 0,
        subtotal: 98.0,
        medication: {
          id: 5,
          produtoId: prodDorflex,
          descricao: 'Dorflex',
          ean: '7891058001209',
          preco: 24.5,
        } as any,
      },
      {
        produtoId: prodVelamox,
        quantity: 1,
        unitPrice: 34.9,
        discount: 0,
        subtotal: 34.9,
        medication: {
          id: 6,
          produtoId: prodVelamox,
          descricao: 'Velamox 1g',
          ean: '7896523214591',
          preco: 34.9,
        } as any,
      },
    ];

    const totais: CartTotals = {
      distinctItems: 6,
      totalVolumes: 13,
      subtotalBruto: 272.7,
      discountTotal: 0,
      totalLiquido: 272.7,
    };

    const cliente: CustomerInfo = {
      name: 'Roberto Carlos',
      cpf: '077.184.064-07',
      convenio: 'PARTICULAR',
    };

    const pv = await PreVendasApiService.salvarPreVenda(
      sacola,
      totais,
      cliente,
      { matricula: 'OP-001', nome: 'Mariana' },
      { id: userA, nome: 'Mariana Balconista' },
      tokenA,
    );

    assert.ok(pv, 'A pré-venda deve ser retornada pela API');
    assert.ok(pv.id, 'Deve conter um ID UUID gerado pelo banco');
    assert.ok(pv.code.startsWith('PV-'), `Código deve seguir padrão PV-, recebido: ${pv.code}`);
    assert.strictEqual(pv.items.length, 6, 'Deve conter exatamente 6 itens');
    assert.strictEqual(pv.total, 272.7);
    assert.strictEqual(pv.customer.name, 'Roberto Carlos');
    assert.strictEqual(pv.status, 'PENDING_CASHIER');

    preVendaCriadaId = pv.id;
    codigoComandaCriada = pv.code;
  });

  it('2. Consultar a pré-venda por SQL independente no PostgreSQL', async () => {
    // Consulta direta sem passar pela API para comprovar que os dados estão fisicamente no PostgreSQL
    const resPv = await db.query(
      `SELECT id, empresa_id, filial_id, codigo_comanda, cliente_nome, cliente_cpf, total_centavos, status
       FROM pre_vendas WHERE id = $1`,
      [preVendaCriadaId],
    );

    assert.strictEqual(resPv.rows.length, 1, 'Deve existir exatamente 1 registro no PostgreSQL');
    const linha = resPv.rows[0] as any;
    assert.strictEqual(linha.empresa_id, empA);
    assert.strictEqual(linha.filial_id, filA);
    assert.strictEqual(linha.codigo_comanda, codigoComandaCriada);
    assert.strictEqual(linha.cliente_nome, 'Roberto Carlos');
    assert.strictEqual(Number(linha.total_centavos), 27270, 'R$ 272,70 deve ser 27270 centavos');
    assert.strictEqual(linha.status, 'PENDENTE');

    // Confere os itens no PostgreSQL
    const resItens = await db.query(
      `SELECT produto_id, quantidade, preco_unitario_centavos, total_item_centavos
       FROM pre_venda_itens WHERE pre_venda_id = $1 ORDER BY numero_item ASC`,
      [preVendaCriadaId],
    );

    assert.strictEqual(resItens.rows.length, 6, 'PostgreSQL deve conter exatamente os 6 itens físicos');
    const itensBanco = resItens.rows as any[];
    assert.strictEqual(Number(itensBanco[0].quantidade), 2);
    assert.strictEqual(Number(itensBanco[0].preco_unitario_centavos), 2690);
    assert.strictEqual(Number(itensBanco[4].quantidade), 4);
    assert.strictEqual(Number(itensBanco[4].preco_unitario_centavos), 2450);
  });

  it('3. Atualizar o navegador (F5) e confirmar que a pré-venda continua disponível', async () => {
    // Simula F5: nenhuma variável em memória do cliente é mantida.
    // O frontend efetua GET /api/pre-vendas/pendentes para recarregar a fila.
    const preVendasRecarregadas = await PreVendasApiService.listarPreVendas(undefined, tokenA);

    assert.ok(preVendasRecarregadas.length > 0, 'Fila não pode estar vazia após F5');
    const encontrada = preVendasRecarregadas.find((p) => p.id === preVendaCriadaId);
    assert.ok(encontrada, 'A pré-venda salva DEVE existir na fila retornada pelo PostgreSQL');
    assert.strictEqual(encontrada.code, codigoComandaCriada);
    assert.strictEqual(encontrada.customer.name, 'Roberto Carlos');
    assert.strictEqual(encontrada.total, 272.7);
    assert.strictEqual(encontrada.items.length, 6, 'Os 6 itens devem estar íntegros após refresh');
  });

  it('4. Fechar e reabrir a aplicação e recuperar os dados pelo código da comanda', async () => {
    // Simula encerramento total da sessão e reinicialização completa
    PreVendasApiService.limparConfiguracaoDeSessao();
    PreVendasApiService.configurarSessao(tokenA, apiBaseUrl);

    const pvRecuperada = await PreVendasApiService.buscarPreVendaPorCodigo(
      codigoComandaCriada,
      tokenA,
    );

    assert.ok(pvRecuperada);
    assert.strictEqual(pvRecuperada.id, preVendaCriadaId);
    assert.strictEqual(pvRecuperada.code, codigoComandaCriada);
    assert.strictEqual(pvRecuperada.items.length, 6);
    assert.strictEqual(pvRecuperada.total, 272.7);
  });

  it('5. Alterar quantidade na pré-venda e confirmar persistência no PostgreSQL', async () => {
    // Carrega a comanda existente para edição na sacola
    const pvAtual = await PreVendasApiService.buscarPreVendaPorId(preVendaCriadaId, tokenA);

    // Altera o Dorflex de 4 unidades para 10 unidades
    const novaSacola = pvAtual.items.map((it) => {
      if (it.produtoId === prodDorflex) {
        const novaQtd = 10;
        return {
          ...it,
          quantity: novaQtd,
          subtotal: novaQtd * it.unitPrice,
        };
      }
      return it;
    });

    const novoTotal = novaSacola.reduce((acc, it) => acc + it.subtotal, 0);
    const novosTotais: CartTotals = {
      distinctItems: novaSacola.length,
      totalVolumes: novaSacola.reduce((acc, it) => acc + it.quantity, 0),
      subtotalBruto: novoTotal,
      discountTotal: 0,
      totalLiquido: novoTotal,
    };

    const atualizada = await PreVendasApiService.atualizarPreVenda(
      preVendaCriadaId,
      novaSacola,
      novosTotais,
      pvAtual.customer,
      { matricula: 'OP-001', nome: 'Mariana' },
      { id: userA, nome: 'Mariana Balconista' },
      tokenA,
    );

    assert.strictEqual(atualizada.id, preVendaCriadaId);
    assert.strictEqual(atualizada.code, codigoComandaCriada, 'Código deve permanecer idêntico');
    assert.strictEqual(atualizada.total, 419.7);

    // Validação física independente via SQL no PostgreSQL
    const resSql = await db.query(
      `SELECT total_centavos FROM pre_vendas WHERE id = $1`,
      [preVendaCriadaId],
    );
    assert.strictEqual(Number(resSql.rows[0].total_centavos), 41970);

    const resItem = await db.query(
      `SELECT quantidade, total_item_centavos FROM pre_venda_itens WHERE pre_venda_id = $1 AND produto_id = $2`,
      [preVendaCriadaId, prodDorflex],
    );
    assert.strictEqual(Number(resItem.rows[0].quantidade), 10, 'Quantidade física no banco deve ser 10');
    assert.strictEqual(Number(resItem.rows[0].total_item_centavos), 24500);
  });

  it('6. Remover item e adicionar novo medicamento confirmando persistência física', async () => {
    const pvAtual = await PreVendasApiService.buscarPreVendaPorId(preVendaCriadaId, tokenA);

    // Remove Losartana (prodLosartana) e adiciona Omeprazol 20mg (2 unidades a R$ 22,00)
    const sacolaSemLosartana = pvAtual.items.filter((it) => it.produtoId !== prodLosartana);
    sacolaSemLosartana.push({
      produtoId: prodOmeprazol,
      quantity: 2,
      unitPrice: 22.0,
      discount: 0,
      subtotal: 44.0,
      medication: {
        id: 7,
        produtoId: prodOmeprazol,
        descricao: 'Omeprazol 20mg',
        ean: '7896523210007',
        preco: 22.0,
      } as any,
    });

    const novoTotal = sacolaSemLosartana.reduce((acc, it) => acc + it.subtotal, 0);
    const novosTotais: CartTotals = {
      distinctItems: sacolaSemLosartana.length,
      totalVolumes: sacolaSemLosartana.reduce((acc, it) => acc + it.quantity, 0),
      subtotalBruto: novoTotal,
      discountTotal: 0,
      totalLiquido: novoTotal,
    };

    const atualizada = await PreVendasApiService.atualizarPreVenda(
      preVendaCriadaId,
      sacolaSemLosartana,
      novosTotais,
      pvAtual.customer,
      { matricula: 'OP-001', nome: 'Mariana' },
      { id: userA, nome: 'Mariana Balconista' },
      tokenA,
    );

    assert.strictEqual(atualizada.items.length, 6, 'Removeu 1 e adicionou 1: total de 6 itens');

    // Validação física independente via SQL
    const resLosartana = await db.query(
      `SELECT * FROM pre_venda_itens WHERE pre_venda_id = $1 AND produto_id = $2`,
      [preVendaCriadaId, prodLosartana],
    );
    assert.strictEqual(resLosartana.rows.length, 0, 'Losartana deve ter sido removida do banco');

    const resOmeprazol = await db.query(
      `SELECT quantidade, preco_unitario_centavos FROM pre_venda_itens WHERE pre_venda_id = $1 AND produto_id = $2`,
      [preVendaCriadaId, prodOmeprazol],
    );
    assert.strictEqual(resOmeprazol.rows.length, 1, 'Omeprazol deve ter sido gravado no banco');
    assert.strictEqual(Number(resOmeprazol.rows[0].quantidade), 2);
  });

  it('7. Simular falha da API e confirmar que a interface não informa sucesso falso', async () => {
    // 1. Produto sem cadastro oficial na base (sem UUID prévio e não encontrado no catálogo)
    const sacolaNaoCadastrada: CartItemBalcao[] = [
      {
        quantity: 1,
        unitPrice: 10,
        discount: 0,
        subtotal: 10,
        medication: {
          id: 999,
          descricao: 'Produto Fantasma Sem Cadastro',
          ean: '9999999999999',
          preco: 10,
        } as any,
      },
    ];

    const totais: CartTotals = {
      distinctItems: 1,
      totalVolumes: 1,
      subtotalBruto: 10,
      discountTotal: 0,
      totalLiquido: 10,
    };

    // Chamada com produto fantasma não cadastrado na base oficial
    await assert.rejects(
      PreVendasApiService.salvarPreVenda(
        sacolaNaoCadastrada,
        totais,
        { name: 'Teste Falha Produto' },
        { matricula: 'OP-001', nome: 'Mariana' },
        undefined,
        tokenA,
      ),
      (erro: any) => {
        assert.ok(erro instanceof PreVendaApiError);
        assert.strictEqual(erro.codigo, 'PRODUTO_NAO_CADASTRADO');
        return true;
      },
    );

    // 2. Chamada com UUID inexistente no banco: API rejeita com erro HTTP 400
    const sacolaUuidInexistente: CartItemBalcao[] = [
      {
        produtoId: '99999999-9999-4999-a999-999999999999',
        quantity: 1,
        unitPrice: 10,
        discount: 0,
        subtotal: 10,
      },
    ];

    await assert.rejects(
      PreVendasApiService.salvarPreVenda(
        sacolaUuidInexistente,
        totais,
        { name: 'Teste Falha UUID' },
        { matricula: 'OP-001', nome: 'Mariana' },
        undefined,
        tokenA,
      ),
      (erro: any) => {
        assert.ok(erro instanceof PreVendaApiError);
        assert.strictEqual(erro.status, 400);
        return true;
      },
    );

    // 3. Chamada com token inválido rejeitada sem gravar nada
    await assert.rejects(
      PreVendasApiService.salvarPreVenda(
        sacolaNaoCadastrada,
        totais,
        { name: 'Teste Falha Auth' },
        { matricula: 'OP-001', nome: 'Mariana' },
        undefined,
        'token_falso_invalido_xyz',
      ),
      (erro: any) => {
        assert.ok(erro instanceof PreVendaApiError);
        return true;
      },
    );

    // Comprova que nenhuma comanda com nome de teste de falha foi gravada no PostgreSQL
    const resSql = await db.query(`SELECT count(*) as total FROM pre_vendas WHERE cliente_nome LIKE 'Teste Falha%'`);
    assert.strictEqual(Number(resSql.rows[0].total), 0, 'Nenhum dado espúrio pode persistir no banco');
  });

  it('8. Repetir uma solicitação (retry) e verificar que a idempotência não cria duplicidade', async () => {
    const chaveIdempotenciaTeste = 'idemp-balcao-teste-unico-999';

    const sacola: CartItemBalcao[] = [
      {
        produtoId: prodParacetamol,
        quantity: 1,
        unitPrice: 9.9,
        discount: 0,
        subtotal: 9.9,
        medication: {
          id: 4,
          produtoId: prodParacetamol,
          descricao: 'Paracetamol 750mg',
          ean: '7896004708829',
          preco: 9.9,
        } as any,
      },
    ];

    const totais: CartTotals = {
      distinctItems: 1,
      totalVolumes: 1,
      subtotalBruto: 9.9,
      discountTotal: 0,
      totalLiquido: 9.9,
    };

    // Primeira tentativa
    const pv1 = await PreVendasApiService.salvarPreVenda(
      sacola,
      totais,
      { name: 'Cliente Retry Idempotente' },
      { matricula: 'OP-001', nome: 'Mariana' },
      undefined,
      tokenA,
      chaveIdempotenciaTeste,
    );

    // Segunda tentativa imediata com a mesma chave (simulação de retry por timeout de rede)
    const pv2 = await PreVendasApiService.salvarPreVenda(
      sacola,
      totais,
      { name: 'Cliente Retry Idempotente' },
      { matricula: 'OP-001', nome: 'Mariana' },
      undefined,
      tokenA,
      chaveIdempotenciaTeste,
    );

    assert.strictEqual(pv1.id, pv2.id, 'Ambas as chamadas devem retornar exatamente a mesma pré-venda');
    assert.strictEqual(pv1.code, pv2.code);

    // Consulta física independente no PostgreSQL: comprova que gerou exatamente 1 linha
    const resCount = await db.query(
      `SELECT count(*) as total FROM pre_vendas WHERE codigo_comanda = $1`,
      [pv1.code],
    );
    assert.strictEqual(Number(resCount.rows[0].total), 1, 'Idempotência deve impedir duplicidade no banco');
  });

  it('9. Confirmar isolamento multi-tenant entre empresas e filiais', async () => {
    // Usuário B da Empresa B consulta a lista de pré-vendas
    const listaEmpresaB = await PreVendasApiService.listarPreVendas(undefined, tokenB);

    // A pré-venda criada pela Empresa A NÃO pode aparecer para a Empresa B
    const vazamento = listaEmpresaB.find((p) => p.id === preVendaCriadaId || p.code === codigoComandaCriada);
    assert.strictEqual(vazamento, undefined, 'Empresa B não pode enxergar comandas da Empresa A');

    // Tentativa direta de buscar comanda da Empresa A usando token da Empresa B
    await assert.rejects(
      PreVendasApiService.buscarPreVendaPorCodigo(codigoComandaCriada, tokenB),
      (erro: any) => {
        assert.ok(erro instanceof PreVendaApiError);
        assert.strictEqual(erro.status, 404);
        return true;
      },
    );
  });

  it('10. Confirmar que a experiência de uso do Balcão continua rápida (sub-100ms)', async () => {
    const inicio = Date.now();
    const lista = await PreVendasApiService.listarPreVendas(undefined, tokenA);
    const duracao = Date.now() - inicio;

    assert.ok(Array.isArray(lista));
    assert.ok(
      duracao < 100,
      `A consulta de pré-vendas no Balcão deve responder em menos de 100ms. Duração: ${duracao}ms`,
    );
  });
});
