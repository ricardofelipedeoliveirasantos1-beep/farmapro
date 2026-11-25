# FarmaPro — Segregação de Ambientes, Bancos e Credenciais

> **Documento Oficial de Engenharia — Ação 01**  
> **Objetivo:** Estabelecer uma base segura de trabalho com isolamento absoluto entre Desenvolvimento, Homologação (Staging) e Produção.

---

## 1. Princípios de Segregação

1. **Bancos Fisicamente Distintos:** Nenhum ambiente compartilha o mesmo banco de dados ou instância Supabase com outro.
2. **Isolamento de Credenciais:** As chaves de criptografia, segredos de JWT e credenciais de banco são exclusivas por ambiente.
3. **Proibição de Dados Reais em Dev/Staging:** Ambientes de desenvolvimento e homologação utilizam dados sintéticos ou mascarados em conformidade com a LGPD.
4. **Proteção contra Execução Acidental:** Scripts destrutivos (drops, truncates, migrations não homologadas) possuem guardas programáticas que impedem execução fora do ambiente correto.

---

## 2. Matriz de Ambientes

| Parâmetro | Desenvolvimento (Dev) | Homologação (Staging) | Produção (Prod) |
| :--- | :--- | :--- | :--- |
| **`NODE_ENV`** | `development` | `staging` | `production` |
| **Instância de Banco** | PostgreSQL Local / Supabase Dev | Supabase Staging Dedicado | Supabase Cluster Produção |
| **Modo de Conexão** | Direto (Porta 5432) | Pooler (Porta 6543) | Pooler Transacional (Porta 6543) |
| **SSL do Banco** | Opcional (`false`/`true`) | Obrigatório (`true`) | Obrigatório Estrito (`rejectUnauthorized: true`) |
| **Pool de Conexões** | Mín: 2, Máx: 10 | Mín: 2, Máx: 15 | Mín: 5, Máx: 25 |
| **URL da API Backend** | `http://localhost:3333/api` | `https://staging-api.farmapro.com.br/api` | `https://api.farmapro.com.br/api` |
| **URL do Frontend Web** | `http://localhost:5173` | `https://homologacao.farmapro.com.br` | `https://app.farmapro.com.br` |
| **CORS** | `localhost:5173`, `localhost:3000` | Domínios internos de staging | Apenas domínios oficiais registrados |
| **Tolerância a Mocks** | Sim (fallback seguro em dev) | Não (integração real obrigatória) | Não (estritamente real) |
| **Logs** | Verboso (`debug`) | Informativo (`info`) | Redigido (`warn` / `error` com sanitização) |
| **Segredo JWT** | Chave de desenvolvimento | Chave forte de homologação | Chave pseudo-aleatória de 64+ bytes |

---

## 3. Estrutura de Arquivos de Configuração

Cada aplicação do monorepo possui suas variáveis segregadas:

```
FarmaPro/
├── .env.development              # Configuração global de desenvolvimento
├── .env.staging                  # Configuração global de homologação
├── .env.production.example       # Template para ambiente de produção
├── apps/
│   ├── api/
│   │   ├── .env.development      # Backend dev
│   │   ├── .env.staging          # Backend homologação
│   │   └── .env.production.example # Template backend produção
│   └── web/
│       ├── .env.development      # Frontend dev
│       ├── .env.staging          # Frontend homologação
│       └── .env.production.example # Template frontend produção
```

---

## 4. Política de Migrações e Mudanças de Esquema

* As migrações devem ser testadas primeiramente na suite automatizada em memória (`PGlite`).
* Em seguida, devem ser aplicadas no banco de **Homologação** via `npm run migrate`.
* Apenas após validação completa e homologação com testes ponta a ponta é autorizada a execução em **Produção**.
* Antes de qualquer migração em Produção ou Homologação, é mandatório executar a rotina de backup:
  ```bash
  npm run db:backup
  ```

---

## 5. Rotina de Backup e Recuperação de Desastres

* **Backup:** `npm run db:backup` gera um dump SQL e JSON em `database/backup/dumps/`.
* **Restauração:** `npm run db:restore [caminho_do_dump]` recompõe a base com validação de chaves estrangeiras e integridade referencial.
* **Teste Automatizado:** `npm run test` inclui a validação da integridade de backup e restauração (`teste-backup-e-restauracao.test.ts`).
