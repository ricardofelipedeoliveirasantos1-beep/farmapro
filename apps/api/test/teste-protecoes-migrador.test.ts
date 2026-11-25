import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  mascararUrlConexao,
  validarDestinoMigracao,
  SUPABASE_PROJECT_REF_ESPERADO,
  executarMigracoes,
} from '../src/scripts/migrar-banco.js';

describe('FarmaPro — Etapa 02: Testes de Proteção e Segurança do Runner de Migrações', () => {
  it('1. Deve mascarar senhas e segredos na URL de conexão sem vazar credenciais', () => {
    const urlComSenha = 'postgresql://postgres:MinhaSenhaSecreta123@db.dbypiyhrvevurlbuseut.supabase.co:5432/postgres';
    const mascarada = mascararUrlConexao(urlComSenha);

    assert.ok(!mascarada.includes('MinhaSenhaSecreta123'), 'A senha real NUNCA deve aparecer na URL mascarada');
    assert.ok(mascarada.includes('********'), 'A senha deve ser substituída por asteriscos');
    assert.ok(mascarada.includes('dbypiyhrvevurlbuseut'), 'O projeto deve continuar visível para conferência');
  });

  it('2. Deve recusar execução quando DATABASE_URL estiver ausente ou vazia', () => {
    const res1 = validarDestinoMigracao(undefined);
    assert.strictEqual(res1.valido, false);
    assert.match(res1.motivo || '', /DATABASE_URL está ausente/);

    const res2 = validarDestinoMigracao('');
    assert.strictEqual(res2.valido, false);
    assert.match(res2.motivo || '', /DATABASE_URL está ausente/);
  });

  it('3. Deve bloquear execução acidental em localhost (sem fallback cego de produção)', () => {
    const urlLocal = 'postgresql://postgres:123@localhost:5432/farmapro_dev';
    const res = validarDestinoMigracao(urlLocal, false);

    assert.strictEqual(res.valido, false);
    assert.match(res.motivo || '', /Destino não autorizado/);
    assert.ok(!res.motivo?.includes('123'), 'O motivo do erro não deve expor a senha local');
  });

  it('4. Deve bloquear execução se apontar para projeto Supabase incorreto / diferente', () => {
    const urlOutroProjeto = 'postgresql://postgres:segredo@db.projeto_estranho_9999.supabase.co:5432/postgres';
    const res = validarDestinoMigracao(urlOutroProjeto, false);

    assert.strictEqual(res.valido, false);
    assert.match(res.motivo || '', /Destino não autorizado/);
    assert.ok(!res.motivo?.includes('segredo'), 'Credencial deve permanecer protegida');
  });

  it('5. Deve validar e autorizar quando a URL apontar para o projeto oficial dbypiyhrvevurlbuseut', () => {
    // URL Direta (porta 5432)
    const urlDireta = `postgresql://postgres:senha_super_secreta@db.${SUPABASE_PROJECT_REF_ESPERADO}.supabase.co:5432/postgres`;
    const resDireta = validarDestinoMigracao(urlDireta);
    assert.strictEqual(resDireta.valido, true);
    assert.strictEqual(resDireta.projetoIdentificado, SUPABASE_PROJECT_REF_ESPERADO);

    // URL Pooler PgBouncer (porta 6543)
    const urlPooler = `postgresql://postgres.${SUPABASE_PROJECT_REF_ESPERADO}:senha_super_secreta@aws-0-us-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true`;
    const resPooler = validarDestinoMigracao(urlPooler);
    assert.strictEqual(resPooler.valido, true);
    assert.strictEqual(resPooler.projetoIdentificado, SUPABASE_PROJECT_REF_ESPERADO);
  });

  it('6. O runner executarMigracoes() deve lançar erro fatal se invocado sem DATABASE_URL e sem poolOverride', async () => {
    const urlOriginal = process.env.DATABASE_URL;
    try {
      delete process.env.DATABASE_URL;
      await assert.rejects(
        async () => {
          await executarMigracoes();
        },
        /BLOQUEIO DE SEGURANÇA/,
        'Deve abortar com erro de bloqueio de segurança imediato'
      );
    } finally {
      if (urlOriginal) {
        process.env.DATABASE_URL = urlOriginal;
      }
    }
  });
});
