# FarmaPro — Plataforma SaaS de Gestão Farmacêutica

> **Versão:** 0.1.0 (Preparação de Produção — Ação 01)  
> **Idioma Padrão:** Português do Brasil (pt-BR)  
> **Padrão Visual:** Exclusivamente Light Mode  
> **Status:** Fundação Estrutural, RLS Multi-Tenant, Balcão & PDV Validados  
> **Branch de Trabalho:** `preparacao-producao`

---

## 1. Visão Geral

O **FarmaPro** é uma plataforma SaaS profissional para gestão de farmácias e drogarias de pequeno e médio porte no Brasil. O sistema contempla rotinas de frente de caixa (PDV), balcão de atendimento e pré-vendas (comandas curtas), controle rigoroso de estoque por lotes e validades (FEFO), gestão de compras/recebimento, controle multiempresa/multifilial com isolamento de **Row-Level Security (RLS)** e capacidade de operação contínua.

---

## 2. Status Real do Projeto: O que Funciona, Demonstração e Planejado

### 2.1. O que Funciona (100% Real e Auditado)
- **Balcão de Atendimento (Consulta & Pré-Vendas):**
  - Pesquisa rápida de medicamentos por nome, princípio ativo, código interno ou leitor EAN com multiplicador de quantidade (ex: `3*dip`).
  - Sacola de compras com controle de subtotais, descontos unitários e desconto global (`Ctrl+D`).
  - Salvamento de pré-vendas com gravação transacional persistente no PostgreSQL e geração de comanda curta (ex: `PV-1048`).
  - Edição de pré-vendas existentes preservando rigorosamente o mesmo código de comanda.
  - Identificação individual do colaborador responsável por matrícula e senha operacional.
  - Cancelamento cirúrgico de pré-vendas e impressão térmica formatada.
- **Frente de Caixa (PDV):**
  - Carregamento de comandas de pré-venda emitidas no balcão por leitor de código de barras ou digitação.
  - Pagamentos múltiplos: Dinheiro (com cálculo automático de troco), Cartão de Débito, Cartão de Crédito e PIX.
  - Baixa física e reserva de estoque com conferência rigorosa de validade (FEFO — Primeiro que Vence, Primeiro que Sai).
  - Emissão e resgate de voucher de devolução para vendas canceladas com conferência transacional anti-duplicidade.
  - Abertura, suprimento, sangria e fechamento de turno de caixa com auditoria imutável.
- **Segurança, RLS e Multi-Tenant:**
  - 15 Migrações SQL oficiais com políticas de RLS no PostgreSQL.
  * Isolamento estrito entre empresas e filiais (Empresa A não acessa dados da Empresa B).
  - Auditoria imutável com triggers DDL que impedem desativação ou bypass de regras.
  - Rotina automatizada de **Backup e Restauração de Dados** testada em cenários de desastre (`npm run db:backup` e `npm run db:restore`).

### 2.2. O que é Demonstração / Dados Simulados (Ambientes de Teste)
- **Catálogo Offline Local:** O arquivo `demoCatalogData.ts` fornece catálogo demonstrativo de 12 itens utilizado como fallback de alta disponibilidade caso o terminal opere desconectado ou o banco remoto esteja sem catálogo inicial.
- **Colaboradores de Teste:** As matrículas `01` a `04` (Carlos Silva, Mariana Souza, Ricardo Santos e Dra. Camila Farmacêutica) possuem credenciais operacionais de teste rápido (`123456`) nos ambientes de desenvolvimento e homologação.
- **Impressão Gerencial:** Os comprovantes gerados no Caixa e no Balcão são emitidos em padrão térmico gerencial (`window.print()`).

### 2.3. O que está Planejado (Roadmap de Produção)
1. **Módulo Fiscal Oficial (NFC-e / NF-e):** Geração e assinatura de XML com Certificado Digital A1, transmissão para a SEFAZ estadual e impressão de DANFE NFC-e com QRCode.
2. **TEF Dedicado:** Integração com pinpads e adquirentes bancárias para captura automática de cartões no PDV.
3. **Módulo Farmácia Popular (DataSUS):** Autorização direta de medicamentos subsidiados pelo governo.
4. **Conectores de PBMs:** Integração com autorizadores de benefícios (Funcional Card, Vidalink, Epharma, Orizon).

---

## 3. Estrutura do Repositório (npm Workspaces)

```
FarmaPro/
├── apps/
│   ├── web/               # Frontend Web em React, Vite e Tailwind CSS
│   └── api/               # API Backend Node.js / Fastify em TypeScript
├── packages/
│   ├── shared/            # Contratos de dados, tipos, entidades e utilitários BRL
│   ├── ui/                # Biblioteca de componentes do Design System (Light Mode)
│   └── config/            # Configurações compartilhadas de TypeScript e build
├── database/
│   ├── migrations/        # 15 Migrações oficiais e isolamento por RLS (PostgreSQL)
│   ├── backup/            # Rotinas de Backup e Restauração (dumps SQL e JSON)
│   └── seeds/             # Seeders demonstrativos de farmácias fictícias
├── docs/
│   ├── arquitetura/       # Especificação técnica, RLS e segregação de ambientes
│   ├── auditorias/        # Relatórios de auditoria e diagnóstico inicial (Ação 01)
│   └── decisoes/          # Registros de Decisões de Arquitetura (ADRs)
├── .env.development       # Variáveis de ambiente para Desenvolvimento Local
├── .env.staging           # Variáveis de ambiente para Homologação
├── .env.production.example # Template de variáveis de ambiente para Produção
├── package.json           # Orquestração de workspaces do monorepo
└── README.md              # Documentação principal do projeto
```

---

## 4. Segregação de Ambientes

O projeto possui segregação estrita entre três ambientes:

| Ambiente | Arquivo de Configuração | Finalidade | Banco de Dados |
| :--- | :--- | :--- | :--- |
| **Desenvolvimento** | `.env.development` | Execução local e desenvolvimento de features | PostgreSQL local ou Dev |
| **Homologação** | `.env.staging` | Validação pré-produção, QA e testes ponta a ponta | Supabase Staging Dedicado |
| **Produção** | `.env.production.example` | Ambiente oficial de produção | Supabase Cluster Produção |

Para detalhes sobre regras de SSL, pool de conexões e segredos JWT, consulte [docs/arquitetura/SEPARACAO_AMBIENTES_E_CREDENCIAIS.md](file:///d:/Novo%20Projeto%2001/Painel%20de%20Venda%20Farmacia/docs/arquitetura/SEPARACAO_AMBIENTES_E_CREDENCIAIS.md).

---

## 5. Como Executar

### Pré-requisitos
- **Node.js:** v20+ (Auditado e homologado na versão v24.18.0)
- **npm:** v10+

### Instalação
```bash
npm install
```

### Comandos Principais
* `npm run dev`: Inicia o frontend da aplicação web (`apps/web` na porta 5173).
* `npm run dev:api`: Inicia a API Fastify (`apps/api` na porta 3333).
* `npm run build`: Executa o build de produção de todos os workspaces.
* `npm run typecheck`: Valida a integridade dos tipos TypeScript em modo strict (0 erros).
* `npm test`: Executa a suíte completa de testes automatizados (463 testes passando).
* `npm run lint`: Executa a verificação estática com ESLint.

---

## 6. Rotina de Backup e Restauração do Banco de Dados

Antes de qualquer modificação de esquema, migração ou intervenção em dados:

### Gerar Backup
```bash
npm run db:backup
```
Gera um arquivo SQL executável e um snapshot JSON estruturado em `database/backup/dumps/`.

### Restaurar Backup
```bash
npm run db:restore [caminho_do_arquivo]
```
Se nenhum arquivo for informado, restaura automaticamente o dump mais recente dentro de uma transação protegida.

---

## 7. Diretrizes de Segurança e Boas Práticas

1. **Row-Level Security (RLS):** Cada consulta no banco valida obrigatoriamente a empresa e filial da sessão através de `current_empresa_id()` e `current_filial_id()`.
2. **Moeda e Precisão (BRL):** Todos os valores monetários são manipulados internamente em centavos inteiros (`BigInt` ou `number`), evitando problemas de arredondamento de ponto flutuante.
3. **Auditoria Imutável:** Todas as ações financeiras e de estoque são registradas em logs com proteção contra `UPDATE` ou `DELETE`.
