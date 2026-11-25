# FarmaPro — Diagnóstico Inicial e Base Segura de Trabalho
## Ação 01 — Preparação de Produção

> **Status:** Concluído com Sucesso  
> **Branch Ativa:** `preparacao-producao`  
> **Data:** 24/11/2026  
> **Ambiente de Auditoria:** Node.js v24.18.0 | npm 10+ | Windows 11  

---

## 1. Objetivo da Ação 01

Garantir que as correções e a preparação para produção ocorram sobre uma **base estável, reprodutível e protegida contra perda de dados ou regressões acidentais**.

---

## 2. Inventário de Execução dos Comandos de Verificação

Todos os comandos de qualidade e integridade do projeto foram executados no monorepo e tiveram seus resultados tabulados antes de quaisquer novas alterações:

| Comando | Escopo | Resultado | Detalhes |
| :--- | :--- | :--- | :--- |
| **`npm run typecheck`** | Monorepo (`api`, `web`, `shared`, `ui`) | **Aprovado (0 erros)** | Todos os tipos TypeScript estritos validados sem inconsistências. |
| **`npm run build`** | Monorepo (`api`, `web`, `shared`, `ui`) | **Aprovado (0 erros)** | Bundle Vite gerado: `index.html` (1.84 kB), CSS (67.74 kB), JS (494.87 kB). API compilada via `tsc`. |
| **`npm test`** | Monorepo (3 suítes principais) | **Aprovado (463 testes / 0 falhas)** | 204 testes em `@farmapro/api`, 244 testes em `@farmapro/web`, 15 testes em `@farmapro/shared`. |
| **`npm run lint`** | Monorepo (`eslint .`) | **0 Erros (45 warnings)** | Warnings estritos de tipagem (`no-explicit-any` em adapters de rede e variáveis `err` não lidas em catch). |

---

## 3. Rotina de Backup e Restauração Testada

Conforme exigido pelo critério de segurança (*"A restauração do backup deve ser testada antes de mudanças que afetem dados importantes"*), foi desenvolvida e testada uma rotina transacional de dump e restauração:

### 3.1. Scripts Disponíveis
* **Backup:** `npm run db:backup` (`database/backup/backup-banco.ts`)
  * Conecta ao banco de dados e gera dump estruturado em formato **SQL** (`.sql`) e snapshot **JSON** (`.json`) em `database/backup/dumps/`.
  * Preserva integridade referencial ordenando a exportação conforme hierarquia de chaves estrangeiras (`empresas` → `filiais` → `cargos` → `usuarios` → `produtos` → `lotes` → `pre_vendas` → `vendas`).
* **Restauração:** `npm run db:restore` (`database/backup/restaurar-banco.ts`)
  * Restaura a base em bloco transacional seguro (`BEGIN ... COMMIT`) utilizando `SET session_replication_role = 'replica'` para evitar bloqueios de constraints intermediárias e restaurando para `'origin'` ao término.

### 3.2. Teste Automatizado de Restauração em Cenário de Desastre
O teste [teste-backup-e-restauracao.test.ts](file:///d:/Novo%20Projeto%2001/Painel%20de%20Venda%20Farmacia/apps/api/test/teste-backup-e-restauracao.test.ts) foi adicionado à suíte oficial do backend e comprovou:
1. Geração de backup SQL e JSON com dados íntegros.
2. Simulação de perda catastrófica (deleção de empresas, filiais, usuários, produtos e pré-vendas).
3. Restauração 100% precisa dos registros via SQL.
4. Restauração 100% precisa via snapshot JSON.

---

## 4. Segregação de Ambientes e Credenciais

Foi estabelecida a separação física e lógica entre os três ambientes do FarmaPro:

1. **Desenvolvimento (`.env.development`):**
   * Aponta para instâncias locais ou de teste rápido (`NODE_ENV=development`).
   * Tolera dados de demonstração para agilidade de design e navegação.
2. **Homologação (`.env.staging`):**
   * Aponta para banco de homologação isolado na nuvem (`NODE_ENV=staging`).
   * Pooler transacional (porta 6543) com SSL obrigatório.
   * RLS ativo em modo estrito, sem mocks permissivos.
3. **Produção (`.env.production.example`):**
   * Template seguro sem segredos versionados (`NODE_ENV=production`).
   * JWT_SECRET forte de 64+ bytes.
   * SSL com validação de certificados e CORS restrito a domínios registrados.
   * Documentação detalhada em [SEPARACAO_AMBIENTES_E_CREDENCIAIS.md](file:///d:/Novo%20Projeto%2001/Painel%20de%20Venda%20Farmacia/docs/arquitetura/SEPARACAO_AMBIENTES_E_CREDENCIAIS.md).

---

## 5. Mapeamento do Estado Atual: O que Funciona, Demonstração e Planejado

### 5.1. O que Funciona (Pronto e Auditado)
* **Balcão de Atendimento e Consulta:**
  * Pesquisa de medicamentos e visualização de estoque/lotes.
  * Sacola de compras com cálculo preciso de subtotais, quantidades e desconto global.
  * Emissão de Pré-Vendas / Comandas curtas (ex: `PV-1048`) persistidas no banco.
  * Edição de pré-vendas existentes preservando o mesmo código identificador.
  * Cancelamento e impressão térmica de comandas de pré-venda.
  * Identificação de vendedor responsável por matrícula e senha operacional.
* **Frente de Caixa (PDV):**
  * Puxada de comanda emitida no balcão por leitor de código de barras ou digitação.
  * Formas de pagamento integradas: Dinheiro (com cálculo automático de troco), Cartão de Débito, Cartão de Crédito e PIX.
  * Fechamento de venda com baixa física em estoque por conferência FEFO (Primeiro que Vence, Primeiro que Sai).
  * Emissão de voucher de devolução para vendas canceladas com conferência transacional.
  * Abertura, suprimento, sangria e fechamento de turno de caixa com auditoria imutável.
* **Segurança e Arquitetura Multiempresa:**
  * 15 Migrações SQL oficiais com Row-Level Security (RLS) habilitado.
  * Isolamento estrito entre empresas e filiais (Empresa A não acessa dados da Empresa B).
  * Bloqueio contra escalonamento de privilégios e proteção a nível de gatilhos DDL.
  * Rotina de Backup e Restauração testada com sucesso.

### 5.2. O que é Demonstração / Dados Simulados (Gaps a Resolver)
* **Catálogo Offline / Fallback Local:**
  * O arquivo `apps/web/src/services/demoCatalogData.ts` fornece uma lista de 12 medicamentos demonstrativos (Dipirona, Losartana, Amoxicilina, etc.) utilizada quando o banco de dados remoto não possui produtos cadastrados ou quando o atendente opera offline.
* **Usuários Fictícios de Demonstração:**
  * Matrículas `01` (Carlos Silva), `02` (Mariana Souza), `03` (Ricardo Santos) e `04` (Dra. Camila Farmacêutica) possuem credenciais operacionais de teste rápido (`123456`) para facilitar a homologação de tela. Em ambiente de produção real, as senhas devem ser cadastradas individualmente via painel administrativo.
* **Emissão de Cupom Fiscal Não Fiscal:**
  * O comprovante emitido atualmente no Caixa e no Balcão é um cupom gerencial/operacional impresso via navegador (`window.print()`), não possuindo validade fiscal perante a SEFAZ.

### 5.3. O que está Planejado (Roadmap de Produção)
1. **Emissão Fiscal Oficial (NFC-e / NF-e):**
   * Geração de XML assinado com Certificado Digital A1.
   * Comunicação SOAP/REST com webservices da SEFAZ estadual.
   * Geração de DANFE NFC-e com QRCode oficial e protocolo de autorização.
   * Transmissão em contingência offline (EPEC / Contingência Offline).
2. **Integração TEF (Transferência Eletrônica de Fundos):**
   * Pinpad com adquirentes (Cielo, Stone, Rede, PagBank) para recebimento de cartão sem digitação manual de valor no terminal.
3. **Módulo Oficial de Farmácia Popular (DataSUS):**
   * Conector com o portal do Ministério da Saúde para validação de CPF e autorização de medicamentos gratuitos / subsidiados.
4. **Módulo de PBMs (Programas de Benefício em Medicamentos):**
   * Integração com autorizadores (Funcional Card, Vidalink, Epharma, Orizon).

---

## 6. Conclusão e Critério de Avanço

A **Ação 01 foi cumprida em sua totalidade**:
* Branch de trabalho `preparacao-producao` isolada e ativa.
* Backup e restauração validados e cobertos por testes automatizados.
* Ambientes de desenvolvimento, homologação e produção segregados.
* Diagnóstico inicial de 100% dos testes e verificações estáticas documentado.
* O projeto está apto para o avanço das próximas etapas do Plano de Execução FarmaPro.
