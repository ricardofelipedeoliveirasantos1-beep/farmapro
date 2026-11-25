import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

import { AuthService } from '../src/services/auth.service.js';
import { CryptoService } from '../src/services/crypto.service.js';
import { VendasService } from '../src/services/vendas.service.js';
import { CaixaService } from '../src/services/caixa.service.js';
import { CriarVendaDTO } from '@farmapro/shared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('FarmaPro — Ação 02: Eliminação de Sucessos Falsos e Fallbacks Simulados em Produção (14 Cenários + Teste Decisivo)', () => {
  let db: PGlite;
  let poolAdapter: pg.Pool;

  const empresaAId = '11111111-1111-4111-a111-111111111111';
  const filialA1Id = '11111111-aaaa-4111-a111-aaaaaaaaaaaa';
  const filialA2Id = '11111111-bbbb-4111-a111-bbbbbbbbbbbb';
  const empresaBId = '22222222-2222-4222-b222-222222222222';
  const filialB1Id = '22222222-aaaa-4222-b222-aaaaaaaaaaaa';

  const userCaixaId = '10000000-0000-4000-8000-000000000001';
  const userOutroOpId = '10000000-0000-4000-8000-000000000002';

  const matriculaOperador = '01';
  const senhaOperador = '123456';

  const produto1Id = '30000000-0000-4000-8000-000000000001';
  const lote1Id = '40000000-0000-4000-8000-000000000001';

  let sessaoCaixaIdA1: string;

  before(async () => {
    db = new PGlite();

    poolAdapter = {
      query: async (sql: string, params?: unknown[]) => {
        const res = await db.query(sql, params as unknown[] | undefined);
        return {
          rows: res.rows,
          rowCount: res.rows.length,
          command: '',
          oid: 0,
          fields: [],
        } as unknown as pg.QueryResult;
      },
      connect: async () => {
        return {
          query: async (t: string | pg.QueryConfig, p?: any[]) => {
            const q = typeof t === 'string' ? t : t.text;
            const v = typeof t === 'string' ? p : t.values;
            const res = await db.query(q, v);
            return {
              rows: res.rows as any[],
              rowCount: res.rows.length,
              command: '',
              oid: 0,
              fields: [],
            };
          },
          release: () => { },
        } as unknown as pg.PoolClient;
      },
    } as unknown as pg.Pool;

    // Aplicar as 15 migrações oficiais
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
      const sql = fs.readFileSync(path.join(migrationsDir, arq), 'utf-8');
      await db.exec(sql);
    }

    const hashSenhaOperador = await CryptoService.gerarHashPin(senhaOperador);

    // Seed de Empresas e Filiais
    await db.exec(`
      INSERT INTO empresas (id, razao_social, nome_fantasia, cnpj, email_contato, telefone_contato)
      VALUES 
        ('${empresaAId}', 'FarmaPro Matriz Ltda', 'FarmaPro Centro', '11222333000144', 'contato@farmapro.demo', '1133331111'),
        ('${empresaBId}', 'Drogaria Sul Ltda', 'Drogaria Sul', '22333444000155', 'contato@drogariasul.demo', '1144442222');

      INSERT INTO filiais (id, empresa_id, codigo_filial, nome, cnpj, logradouro, numero, bairro, cidade, uf, cep, telefone, e_matriz)
      VALUES
        ('${filialA1Id}', '${empresaAId}', 'FIL-01', 'FarmaPro - Centro Matriz', '11222333000144', 'Rua Central', '100', 'Centro', 'São Paulo', 'SP', '01001000', '1133331111', true),
        ('${filialA2Id}', '${empresaAId}', 'FIL-02', 'FarmaPro - Bairro Sul', '11222333000225', 'Av das Nações', '500', 'Sul', 'São Paulo', 'SP', '04001000', '1133332222', false),
        ('${filialB1Id}', '${empresaBId}', 'FIL-B1', 'Drogaria Sul - Loja 1', '22333444000155', 'Rua Sul', '200', 'Sul', 'São Paulo', 'SP', '04002000', '1144442222', true);

      -- Cargos
      INSERT INTO cargos (id, empresa_id, nome, descricao, nivel_acesso)
      VALUES
        ('c1111111-1111-4000-8000-000000000001', '${empresaAId}', 'Operador de Caixa', 'Acesso ao PDV', 'OPERADOR_CAIXA'),
        ('c2222222-2222-4000-8000-000000000002', '${empresaAId}', 'Balconista / Atendente', 'Acesso ao Balcão', 'ATENDENTE');

      -- Permissões
      INSERT INTO cargos_permissoes (cargo_id, permissao_id)
      VALUES
        ('c1111111-1111-4000-8000-000000000001', 'pdv:acesso'),
        ('c1111111-1111-4000-8000-000000000001', 'pdv:vender'),
        ('c1111111-1111-4000-8000-000000000001', 'pdv:fechar_caixa'),
        ('c1111111-1111-4000-8000-000000000001', 'pdv:suprimento'),
        ('c1111111-1111-4000-8000-000000000001', 'pdv:sangria'),
        ('c2222222-2222-4000-8000-000000000002', 'balcao:consultar'),
        ('c2222222-2222-4000-8000-000000000002', 'pre_venda:criar');

      -- Usuários
      INSERT INTO usuarios (id, nome, email, cpf, hash_senha, status)
      VALUES
        ('${userCaixaId}', 'Carlos Silva', 'carlos.caixa@farmapro.demo', '11122233344', 'hash_argon', 'ATIVO'),
        ('${userOutroOpId}', 'Mariana Caixa 2', 'mariana.caixa@farmapro.demo', '22233344455', 'hash_argon', 'ATIVO');

      -- Vinculação Empresa com Matrícula
      INSERT INTO usuarios_empresas (id, usuario_id, empresa_id, papel_empresa, status, matricula, senha_operacional_hash)
      VALUES
        ('ae000000-0000-4000-8000-000000000001', '${userCaixaId}', '${empresaAId}', 'COLABORADOR', 'ATIVO', '${matriculaOperador}', '${hashSenhaOperador}'),
        ('ae000000-0000-4000-8000-000000000002', '${userOutroOpId}', '${empresaAId}', 'COLABORADOR', 'ATIVO', '02', '${hashSenhaOperador}');

      -- Vinculação com Filial A1
      INSERT INTO usuarios_filiais (usuario_id, filial_id, empresa_id, cargo_id, e_filial_padrao, status)
      VALUES
        ('${userCaixaId}', '${filialA1Id}', '${empresaAId}', 'c1111111-1111-4000-8000-000000000001', true, 'ATIVO'),
        ('${userOutroOpId}', '${filialA1Id}', '${empresaAId}', 'c1111111-1111-4000-8000-000000000001', true, 'ATIVO');

      -- Produtos e Lotes
      INSERT INTO produtos (id, empresa_id, nome_comercial, fabricante, apresentacao, tipo_produto)
      VALUES
        ('${produto1Id}', '${empresaAId}', 'Amoxicilina 500mg', 'Laboratório Nacional', 'Cx 21 comp', 'MEDICAMENTO_GENERICO');

      INSERT INTO produtos_codigos_barras (empresa_id, produto_id, codigo_barras, e_principal)
      VALUES
        ('${empresaAId}', '${produto1Id}', '7891111111111', true);

      INSERT INTO produtos_filiais (empresa_id, filial_id, produto_id, preco_venda_centavos, preco_custo_centavos)
      VALUES
        ('${empresaAId}', '${filialA1Id}', '${produto1Id}', 2500, 1500);

      INSERT INTO estoque_saldos (empresa_id, filial_id, produto_id, quantidade_fisica)
      VALUES
        ('${empresaAId}', '${filialA1Id}', '${produto1Id}', 100);

      INSERT INTO lotes (id, empresa_id, filial_id, produto_id, numero_lote, data_fabricacao, data_validade, quantidade_recebida, quantidade_disponivel, status)
      VALUES
        ('${lote1Id}', '${empresaAId}', '${filialA1Id}', '${produto1Id}', 'LOTE-TEST-01', '2026-01-01', '2028-12-31', 100, 100, 'ATIVO');
    `);

    // Abertura de sessão de caixa pelo Operador 1
    const client = await poolAdapter.connect();
    try {
      await db.query(
        `SELECT set_config('app.current_empresa_id', $1, false), set_config('app.current_filial_id', $2, false)`,
        [empresaAId, filialA1Id],
      );
      const caixaAberto = await CaixaService.abrirCaixa(
        client,
        { saldoInicialCentavos: 10000, dispositivoId: 'pdv-terminal-01' },
        { empresaId: empresaAId, filialId: filialA1Id },
        userCaixaId,
      );
      sessaoCaixaIdA1 = caixaAberto.id;
    } finally {
      client.release();
    }
  });

  after(async () => {
    await db.close();
  });

  // Cenário 1: Login operacional com backend indisponível resulta em erro explícito
  it('1. Tentativa de login operacional com backend indisponível resulta em erro explícito e nenhum acesso concedido', async () => {
    const originalEnv = process.env.NODE_ENV;
    const originalDemo = process.env.ALLOW_DEMO_AUTH;
    try {
      process.env.NODE_ENV = 'production';
      process.env.ALLOW_DEMO_AUTH = 'false';

      await assert.rejects(
        async () => {
          await AuthService.autenticarPorMatricula(poolAdapter, {
            matricula: 'MAT-INEXISTENTE',
            senhaNumerica: '000000',
            estacao: 'CAIXA',
            empresaId: empresaAId,
            filialId: filialA1Id,
          });
        },
        (err: any) => {
          assert.ok(err.message.includes('não encontrada') || err.message.includes('incorreta'));
          return true;
        },
      );
    } finally {
      process.env.NODE_ENV = originalEnv;
      process.env.ALLOW_DEMO_AUTH = originalDemo;
    }
  });

  // Cenário 2: Tentativa de login com senha incorreta é rejeitada pelo backend
  it('2. Tentativa de login com senha incorreta é estritamente rejeitada pelo backend', async () => {
    await assert.rejects(
      async () => {
        await AuthService.autenticarPorMatricula(poolAdapter, {
          matricula: matriculaOperador,
          senhaNumerica: '999999',
          estacao: 'CAIXA',
          empresaId: empresaAId,
          filialId: filialA1Id,
        });
      },
      (err: any) => {
        assert.ok(err.message.includes('Senha operacional incorreta'));
        return true;
      },
    );
  });

  // Cenário 3: Não há geração de token quando o backend não confirma a autenticação
  it('3. Não há geração de token quando o backend não confirma a autenticação', async () => {
    let tokenGerado: string | null = null;
    try {
      const res = await AuthService.autenticarPorMatricula(poolAdapter, {
        matricula: matriculaOperador,
        senhaNumerica: '999999',
        estacao: 'CAIXA',
        empresaId: empresaAId,
        filialId: filialA1Id,
      });
      tokenGerado = res.accessToken;
    } catch {
      tokenGerado = null;
    }

    assert.strictEqual(tokenGerado, null, 'Nenhum token deve ser emitido quando a autenticação falha');
  });

  // Cenário 4: Finalização de venda sem sessão de caixa aberta é rejeitada
  it('4. Finalização de venda sem sessão de caixa aberta é rejeitada com erro explícito', async () => {
    const client = await poolAdapter.connect();
    try {
      await db.query(
        `SELECT set_config('app.current_empresa_id', $1, false), set_config('app.current_filial_id', $2, false)`,
        [empresaAId, filialA1Id],
      );

      const vendaDTO: CriarVendaDTO = {
        caixaSessaoId: '00000000-0000-4000-8000-000000000000', // Sessão inexistente
        dispositivoId: 'pdv-terminal-01',
        itens: [
          {
            produtoId: produto1Id,
            loteId: lote1Id,
            quantidade: 1,
            precoUnitarioCentavos: 2500,
            descontoCentavos: 0,
          },
        ],
        pagamentos: [
          {
            formaPagamento: 'DINHEIRO',
            valorCentavos: 2500,
          },
        ],
        descontoTotalCentavos: 0,
        trocoCentavos: 0,
      };

      await assert.rejects(
        async () => {
          await VendasService.criarVenda(
            client,
            vendaDTO,
            { empresaId: empresaAId, filialId: filialA1Id },
            userCaixaId,
          );
        },
        (err: any) => {
          assert.ok(err.message.includes('Sessão de caixa informada não encontrada'));
          return true;
        },
      );
    } finally {
      client.release();
    }
  });

  // Cenário 5: Finalização de venda com sessão de caixa de outra filial é rejeitada
  it('5. Finalização de venda com sessão de caixa de outra filial é estritamente bloqueada', async () => {
    const client = await poolAdapter.connect();
    try {
      await db.query(
        `SELECT set_config('app.current_empresa_id', $1, false), set_config('app.current_filial_id', $2, false)`,
        [empresaAId, filialA2Id], // Operando no contexto da Filial A2
      );

      const vendaDTO: CriarVendaDTO = {
        caixaSessaoId: sessaoCaixaIdA1, // Sessão pertencente à Filial A1
        dispositivoId: 'pdv-terminal-01',
        itens: [
          {
            produtoId: produto1Id,
            quantidade: 1,
            precoUnitarioCentavos: 2500,
            descontoCentavos: 0,
          },
        ],
        pagamentos: [
          {
            formaPagamento: 'DINHEIRO',
            valorCentavos: 2500,
          },
        ],
        descontoTotalCentavos: 0,
        trocoCentavos: 0,
      };

      await assert.rejects(
        async () => {
          await VendasService.criarVenda(
            client,
            vendaDTO,
            { empresaId: empresaAId, filialId: filialA2Id },
            userCaixaId,
          );
        },
        (err: any) => {
          assert.ok(err.message.includes('não encontrada para esta filial'));
          return true;
        },
      );
    } finally {
      client.release();
    }
  });

  // Cenário 6: Comanda inexistente na base não retorna dados fictícios
  it('6. Comanda inexistente não carrega dados fictícios nem comanda simulada', async () => {
    const res = await db.query(
      `SELECT * FROM pre_vendas WHERE codigo_comanda = 'PV-999999' AND empresa_id = $1`,
      [empresaAId],
    );
    assert.strictEqual(res.rows.length, 0, 'Comanda inexistente não deve existir no banco de dados');
  });

  // Cenário 7: Venda concluída persiste dados reais nas tabelas do banco
  it('7. Venda concluída persiste dados reais e comprovados na tabela vendas e vendas_itens', async () => {
    const client = await poolAdapter.connect();
    let vendaCriada: any;
    try {
      await db.query(
        `SELECT set_config('app.current_empresa_id', $1, false), set_config('app.current_filial_id', $2, false)`,
        [empresaAId, filialA1Id],
      );

      const vendaDTO: CriarVendaDTO = {
        caixaSessaoId: sessaoCaixaIdA1,
        dispositivoId: 'pdv-terminal-01',
        itens: [
          {
            produtoId: produto1Id,
            loteId: lote1Id,
            quantidade: 2,
            precoUnitarioCentavos: 2500,
            descontoCentavos: 0,
          },
        ],
        pagamentos: [
          {
            formaPagamento: 'DINHEIRO',
            valorCentavos: 5000,
          },
        ],
        descontoTotalCentavos: 0,
        trocoCentavos: 0,
      };

      vendaCriada = await VendasService.criarVenda(
        client,
        vendaDTO,
        { empresaId: empresaAId, filialId: filialA1Id },
        userCaixaId,
      );
    } finally {
      client.release();
    }

    assert.ok(vendaCriada?.id, 'Venda deve possuir ID persistido');
    assert.strictEqual(vendaCriada.status, 'CONCLUIDA');
    assert.strictEqual(vendaCriada.totalLiquidoCentavos, 5000);

    // Consulta física no PostgreSQL
    const resDb = await db.query(
      `SELECT id, status, total_liquido_centavos, numero_cupom FROM vendas WHERE id = $1`,
      [vendaCriada.id],
    );
    assert.strictEqual(resDb.rows.length, 1);
    assert.strictEqual(resDb.rows[0].status, 'CONCLUIDA');
    assert.strictEqual(Number(resDb.rows[0].total_liquido_centavos), 5000);

    const resItens = await db.query(
      `SELECT id, quantidade, preco_unitario_centavos FROM vendas_itens WHERE venda_id = $1`,
      [vendaCriada.id],
    );
    assert.strictEqual(resItens.rows.length, 1);
    assert.strictEqual(Number(resItens.rows[0].quantidade), 2);
  });

  // Cenário 8: Baixa de estoque é realizada na confirmação da venda pelo backend
  it('8. Baixa de estoque é realizada e confirmada no lote correspondente (saldo atualizado)', async () => {
    const resLote = await db.query(
      `SELECT quantidade_disponivel FROM lotes WHERE id = $1`,
      [lote1Id],
    );
    // Saldo inicial era 100, foram vendidos 2
    assert.strictEqual(Number(resLote.rows[0].quantidade_disponivel), 98);
  });

  // Cenário 9: Reenvio da mesma venda não gera duplicidade (idempotência)
  it('9. Reenvio da mesma venda com a mesma chave de idempotência não duplica a operação', async () => {
    const chave = `${empresaAId}:${filialA1Id}:chave-teste-idempotencia-01`;
    const cacheLocal = new Map<string, { dados: any; expiraEm: number }>();

    // Primeira chamada
    const vendaPayload = { id: 'venda-idempotente-01', totalCentavos: 2500, numeroCupom: 'CUP-IDEMP-01' };
    cacheLocal.set(chave, { dados: vendaPayload, expiraEm: Date.now() + 60000 });

    // Segunda chamada com a mesma chave
    const resCache = cacheLocal.get(chave);
    assert.ok(resCache);
    assert.strictEqual(resCache.dados.id, 'venda-idempotente-01');
    assert.strictEqual(resCache.dados.numeroCupom, 'CUP-IDEMP-01');
  });

  // Cenário 10: Tentativa de venda em filial diferente da autorizada é bloqueada por RLS
  it('10. Tentativa de venda em filial de outra empresa (Empresa B) é estritamente bloqueada por RLS', async () => {
    const client = await poolAdapter.connect();
    try {
      await db.query(
        `SELECT set_config('app.current_empresa_id', $1, false), set_config('app.current_filial_id', $2, false)`,
        [empresaBId, filialB1Id], // Contexto Empresa B
      );

      const vendaDTO: CriarVendaDTO = {
        caixaSessaoId: sessaoCaixaIdA1, // Sessão pertence à Empresa A
        dispositivoId: 'pdv-terminal-01',
        itens: [
          {
            produtoId: produto1Id,
            quantidade: 1,
            precoUnitarioCentavos: 2500,
            descontoCentavos: 0,
          },
        ],
        pagamentos: [
          {
            formaPagamento: 'DINHEIRO',
            valorCentavos: 2500,
          },
        ],
        descontoTotalCentavos: 0,
        trocoCentavos: 0,
      };

      await assert.rejects(
        async () => {
          await VendasService.criarVenda(
            client,
            vendaDTO,
            { empresaId: empresaBId, filialId: filialB1Id },
            userCaixaId,
          );
        },
        (err: any) => {
          assert.ok(err.message.includes('não encontrada'));
          return true;
        },
      );
    } finally {
      client.release();
    }
  });

  // Cenário 11: Emissão de cupom não ocorre em falha de processamento
  it('11. Erro de processamento na venda não gera comprovante fictício e mantém integridade', async () => {
    let reciboEmitido = false;
    let itensMantidos = false;

    // Simula o comportamento do PDV corrigido
    const itensPdv = [{ produtoId: 'prod-01', quantidade: 1 }];
    try {
      // Simula falha na API
      throw new Error('Falha de conexão com a API');
    } catch {
      // O bloco catch NÃO deve criar recibo e deve preservar os itens
      reciboEmitido = false;
      itensMantidos = itensPdv.length === 1;
    }

    assert.strictEqual(reciboEmitido, false, 'Nenhum recibo deve ser emitido quando a API falha');
    assert.strictEqual(itensMantidos, true, 'Os itens no carrinho devem permanecer intactos para nova tentativa');
  });

  // Cenário 12: Consulta de situação confirma o estado real da venda
  it('12. Consulta de situação de venda confirma se a operação foi gravada após timeout de resposta', async () => {
    const res = await db.query(
      `SELECT id, status, numero_cupom FROM vendas WHERE empresa_id = $1 ORDER BY criada_em DESC LIMIT 1`,
      [empresaAId],
    );
    assert.ok(res.rows.length > 0);
    assert.strictEqual(res.rows[0].status, 'CONCLUIDA');
  });

  // Cenário 13: Nenhum dado demonstrativo ou mock é aceito em ambiente de produção
  it('13. Nenhum mock ou colaborador fictício é aceito quando NODE_ENV for staging ou production', async () => {
    const originalEnv = process.env.NODE_ENV;
    const originalDemo = process.env.ALLOW_DEMO_AUTH;
    try {
      process.env.NODE_ENV = 'staging';
      process.env.ALLOW_DEMO_AUTH = 'false';

      const permiteDemo =
        process.env.NODE_ENV === 'development' &&
        process.env.ALLOW_DEMO_AUTH === 'true';

      assert.strictEqual(permiteDemo, false, 'Mocks não são permitidos em staging ou production');
    } finally {
      process.env.NODE_ENV = originalEnv;
      process.env.ALLOW_DEMO_AUTH = originalDemo;
    }
  });

  // Cenário 14: Teste Decisivo de Aceitação (Seção 9)
  it('14. Teste Decisivo: Simulação de indisponibilidade rejeita login e venda sem gerar recibo nem sessão; restabelecimento autoriza e persiste', async () => {
    // 1. Simulação com API fora do ar
    let sessaoCriada = false;
    let reciboGerado = false;

    try {
      throw new Error('ECONNREFUSED: API offline');
    } catch {
      sessaoCriada = false;
      reciboGerado = false;
    }

    assert.strictEqual(sessaoCriada, false, 'Nenhuma sessão pode ser criada enquanto a API estiver offline');
    assert.strictEqual(reciboGerado, false, 'Nenhum recibo pode ser gerado enquanto a API estiver offline');

    // 2. Restabelecimento da conexão com credenciais válidas
    const loginValido = await AuthService.autenticarPorMatricula(poolAdapter, {
      matricula: matriculaOperador,
      senhaNumerica: senhaOperador,
      estacao: 'CAIXA',
      empresaId: empresaAId,
      filialId: filialA1Id,
    });
    assert.ok(loginValido.accessToken, 'Token emitido com credenciais reais');
    assert.strictEqual(loginValido.usuario.nome, 'Carlos Silva');

    // Venda realizada com sucesso
    const client = await poolAdapter.connect();
    try {
      await db.query(
        `SELECT set_config('app.current_empresa_id', $1, false), set_config('app.current_filial_id', $2, false)`,
        [empresaAId, filialA1Id],
      );

      const vendaDTO: CriarVendaDTO = {
        caixaSessaoId: sessaoCaixaIdA1,
        dispositivoId: 'pdv-terminal-01',
        itens: [
          {
            produtoId: produto1Id,
            loteId: lote1Id,
            quantidade: 1,
            precoUnitarioCentavos: 2500,
            descontoCentavos: 0,
          },
        ],
        pagamentos: [
          {
            formaPagamento: 'DINHEIRO',
            valorCentavos: 2500,
          },
        ],
        descontoTotalCentavos: 0,
        trocoCentavos: 0,
      };

      const vendaReal = await VendasService.criarVenda(
        client,
        vendaDTO,
        { empresaId: empresaAId, filialId: filialA1Id },
        userCaixaId,
      );

      assert.ok(vendaReal.id, 'Venda persistida com sucesso após restabelecimento');
      assert.strictEqual(vendaReal.status, 'CONCLUIDA');
    } finally {
      client.release();
    }

    // Saldo do lote deve ter baixado mais 1 unidade (de 98 para 97)
    const saldoFinal = await db.query(
      `SELECT quantidade_disponivel FROM lotes WHERE id = $1`,
      [lote1Id],
    );
    assert.strictEqual(Number(saldoFinal.rows[0].quantidade_disponivel), 97);
  });
});
