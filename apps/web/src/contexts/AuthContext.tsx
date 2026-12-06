import React, { createContext, useContext, useState, useEffect } from 'react';
import { ContextoTenant } from '@farmapro/shared';
import { PreVendasApiService } from '../services/preVendasApiService.js';

export interface UsuarioAuth {
  id: string;
  nome: string;
  email: string;
  cpf: string;
  eResponsavelTecnico: boolean;
  status: string;
  matricula?: string;
  cargoNome?: string;
}

export interface FilialDisponivel {
  id: string;
  codigoFilial: string;
  nome: string;
  eMatriz: boolean;
  cargoNome: string;
}

export interface EmpresaDisponivel {
  id: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  papelEmpresa: 'PROPRIETARIO' | 'ADMINISTRADOR' | 'COLABORADOR';
  filiais: FilialDisponivel[];
}

export interface CargoAtual {
  id: string;
  nome: string;
  nivelAcesso: 'ADMIN' | 'GERENTE' | 'FARMACEUTICO' | 'OPERADOR_CAIXA' | 'ATENDENTE';
  papelEmpresa: 'PROPRIETARIO' | 'ADMINISTRADOR' | 'COLABORADOR';
}

export interface OperadorEstacao {
  id: string;
  nome: string;
  matricula: string;
  cargo: string;
  cargoNome?: string;
  papelEmpresa: 'PROPRIETARIO' | 'ADMINISTRADOR' | 'COLABORADOR';
  nivelAcesso: 'ADMIN' | 'GERENTE' | 'FARMACEUTICO' | 'OPERADOR_CAIXA' | 'ATENDENTE';
  filialId?: string;
  filialNome: string;
  filialCodigo: string;
  estacao?: 'CAIXA' | 'BALCAO';
}

interface SessaoOperacionalStorage {
  token: string;
  usuario: UsuarioAuth;
  filial: FilialDisponivel;
  empresa?: EmpresaDisponivel;
  permissoes: string[];
  cargoAtual?: CargoAtual;
  expiraEm: number;
}

const CHAVE_SESSAO_STORAGE = 'farmapro_sessao_operacional';

export interface AuthContextType {
  usuario: UsuarioAuth | null;
  operadorEstacao: OperadorEstacao | null;
  token: string | null;
  tenant: ContextoTenant | null;
  empresaAtiva: EmpresaDisponivel | null;
  filialAtiva: FilialDisponivel | null;
  empresasDisponiveis: EmpresaDisponivel[];
  cargoAtual: CargoAtual | null;
  permissoesEfetivas: string[];
  estacaoAutenticada: 'CAIXA' | 'BALCAO' | null;
  origemPin: boolean;
  autenticado: boolean;
  carregando: boolean;
  erroAuth: string | null;
  login: (email: string, senha: string) => Promise<boolean>;
  loginPin: (pin: string, usuarioId: string, identificadorHardware: string) => Promise<boolean>;
  setSessaoOperacional: (dados: {
    estacao: 'CAIXA' | 'BALCAO';
    escopo?: 'ESTACAO' | 'PORTAL';
    accessToken?: string;
    papelEmpresa?: 'PROPRIETARIO' | 'ADMINISTRADOR' | 'COLABORADOR';
    nivelAcesso?: 'ADMIN' | 'GERENTE' | 'FARMACEUTICO' | 'OPERADOR_CAIXA' | 'ATENDENTE';
    usuario: { id: string; nome: string; email?: string; cpf?: string; matricula?: string; cargo?: string; cargoNome?: string };
    filial: { id: string; nome: string; codigoFilial?: string };
    empresa?: { id: string; nomeFantasia?: string; cnpj?: string };
    permissoes?: string[];
  }) => void;
  selecionarContexto: (empresaId: string, filialId: string) => Promise<boolean>;
  bloquearEstacao: (restaurarPortal?: boolean) => void;
  trocarUsuario: () => void;
  logout: () => void;
  temPermissao: (permissaoId: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Dados Fictícios de Empresas — EXCLUÍDOS em produção.
// O frontend NÃO mais injeta EMPRESAS_DEMO nem EMPRESA_PADRAO automaticamente.
// A inicialização aguarda a resposta da API GET /api/auth/primeiro-acesso-status.

// Identifica rotas de estação operacional (/pdv, /caixa, /balcao) onde NUNCA há reaproveitamento automático de sessão
const ehRotaEstacao = (): boolean => {
  if (typeof window === 'undefined') return false;
  const path = (window.location?.pathname || '').toLowerCase();
  return (
    path.startsWith('/balcao') ||
    path.startsWith('/pdv') ||
    path.startsWith('/caixa')
  );
};

// Leitura segura da sessão do Portal Admin (jamais utilizada para liberar acesso direto em F2/F3)
const obterSessaoPortalSalva = (): SessaoOperacionalStorage | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CHAVE_SESSAO_STORAGE);
    if (!raw) return null;
    const sessao: SessaoOperacionalStorage = JSON.parse(raw);
    if (
      !sessao ||
      !sessao.expiraEm ||
      Date.now() > sessao.expiraEm
    ) {
      localStorage.removeItem(CHAVE_SESSAO_STORAGE);
      return null;
    }
    return sessao;
  } catch {
    return null;
  }
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const estaEmRotaEstacao = ehRotaEstacao();
  const sessaoPortalSalva = obterSessaoPortalSalva();

  // Em abertura de estação (/balcao ou /pdv), limpa qualquer vestígio residual de sessionStorage imediatamente
  if (typeof window !== 'undefined' && estaEmRotaEstacao) {
    try {
      sessionStorage.removeItem(CHAVE_SESSAO_STORAGE);
      sessionStorage.removeItem('farmapro_estacao_isolada');
      sessionStorage.removeItem('farmapro_estacao_desconectada');
    } catch {
      // Ignora indisponibilidade de sessionStorage
    }
  }

  // Se estiver em rota de estação (/pdv ou /balcao), o operador começa SEMPRE bloqueado (null em memória)
  const sessaoInicial = estaEmRotaEstacao ? null : sessaoPortalSalva;

  const [usuario, setUsuario] = useState<UsuarioAuth | null>(() => sessaoInicial?.usuario || null);
  const [token, setToken] = useState<string | null>(() => sessaoInicial?.token || null);
  const [tenant, setTenant] = useState<ContextoTenant | null>(() => {
    if (sessaoInicial && sessaoInicial.empresa?.id) {
      return {
        empresaId: sessaoInicial.empresa.id,
        filialId: sessaoInicial.filial.id,
        usuarioId: sessaoInicial.usuario.id,
      };
    }
    return null;
  });
  const [empresaAtiva, setEmpresaAtiva] = useState<EmpresaDisponivel | null>(() => {
    const fonteEmp = sessaoInicial?.empresa || sessaoPortalSalva?.empresa;
    return fonteEmp?.id ? fonteEmp : null;
  });
  const [filialAtiva, setFilialAtiva] = useState<FilialDisponivel | null>(() => {
    const fonteFil = sessaoInicial?.filial || sessaoPortalSalva?.filial;
    return fonteFil?.id ? fonteFil : null;
  });
  const empresasDisponiveis = empresaAtiva ? [empresaAtiva] : [];
  const [cargoAtual, setCargoAtual] = useState<CargoAtual | null>(() => sessaoInicial?.cargoAtual || null);
  const [permissoesEfetivas, setPermissoesEfetivas] = useState<string[]>(() => sessaoInicial?.permissoes || []);
  // Memória estritamente volátil: somente autenticando matrícula + 6 dígitos na aba atual libera Caixa (F2) ou Balcão (F3)
  const [estacaoAutenticada, setEstacaoAutenticada] = useState<'CAIXA' | 'BALCAO' | null>(null);
  const [operadorEstacao, setOperadorEstacao] = useState<OperadorEstacao | null>(null);
  const [origemPin, setOrigemPin] = useState<boolean>(true);
  const [carregando, setCarregando] = useState<boolean>(false);
  const [erroAuth, setErroAuth] = useState<string | null>(null);

  // Limpa operador volátil ao montar qualquer rota de estação (/balcao, /pdv, /caixa)
  useEffect(() => {
    if (ehRotaEstacao()) {
      PreVendasApiService.limparConfiguracaoDeSessao();
      setOperadorEstacao(null);
      setEstacaoAutenticada(null);
    }
  }, []);

  // Destrói qualquer estado volátil de estação ao fechar aba ou recarregar página (F5 / Ctrl+R)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleDescarregarEstacao = () => {
      PreVendasApiService.limparConfiguracaoDeSessao();
      setOperadorEstacao(null);
      setEstacaoAutenticada(null);
      if (ehRotaEstacao()) {
        setUsuario(null);
        setToken(null);
        setTenant(null);
        setCargoAtual(null);
        setPermissoesEfetivas([]);
        setOrigemPin(false);
      }
      try {
        sessionStorage.removeItem(CHAVE_SESSAO_STORAGE);
        sessionStorage.removeItem('farmapro_estacao_isolada');
        sessionStorage.removeItem('farmapro_estacao_desconectada');
      } catch {
        // Ignora erro de storage ao descarregar
      }
    };
    window.addEventListener('beforeunload', handleDescarregarEstacao);
    window.addEventListener('pagehide', handleDescarregarEstacao);
    return () => {
      window.removeEventListener('beforeunload', handleDescarregarEstacao);
      window.removeEventListener('pagehide', handleDescarregarEstacao);
    };
  }, []);

  // Escuta atualizações de token emitidas pelo PreVendasApiService
  useEffect(() => {
    const handleTokenAtualizado = (e: Event) => {
      const custom = e as CustomEvent<{ token: string }>;
      if (custom.detail?.token) {
        setToken(custom.detail.token);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('farmapro:token-atualizado', handleTokenAtualizado);
      return () => {
        window.removeEventListener('farmapro:token-atualizado', handleTokenAtualizado);
      };
    }
    return undefined;
  }, []);

  // Define sessão operacional (Portal ou Estação volátil em memória sem gravação de storage)
  const setSessaoOperacional = (dados: {
    estacao: 'CAIXA' | 'BALCAO';
    escopo?: 'ESTACAO' | 'PORTAL';
    accessToken?: string;
    papelEmpresa?: 'PROPRIETARIO' | 'ADMINISTRADOR' | 'COLABORADOR';
    nivelAcesso?: 'ADMIN' | 'GERENTE' | 'FARMACEUTICO' | 'OPERADOR_CAIXA' | 'ATENDENTE';
    usuario: { id: string; nome: string; email?: string; cpf?: string; matricula?: string; cargo?: string; cargoNome?: string };
    filial: { id: string; nome: string; codigoFilial?: string };
    empresa?: { id: string; nomeFantasia?: string; cnpj?: string };
    permissoes?: string[];
  }) => {
    const matSegura = String(dados.usuario.matricula ?? '').trim() || 'OP-101';
    let tokenGerado = dados.accessToken;
    if (!tokenGerado) {
      const env = (import.meta as unknown as { env?: Record<string, unknown> }).env;
      const permiteDemo = Boolean(
        env?.DEV &&
        env?.VITE_ALLOW_DEMO_AUTH === 'true'
      );
      if (!permiteDemo) {
        throw new Error('Não é permitido estabelecer sessão operacional sem token de acesso válido da API.');
      }
      tokenGerado = `jwt_operacional_${Date.now()}`;
    }

    const perms = dados.permissoes && dados.permissoes.length > 0
      ? dados.permissoes
      : dados.estacao === 'CAIXA'
      ? ['pdv:acesso', 'pdv:vender', 'pdv:fechar_caixa']
      : ['balcao:consultar', 'balcao:acesso', 'pre_venda:criar', 'pdv:acesso'];

    const ehPerfilAdmin =
      dados.papelEmpresa === 'PROPRIETARIO' ||
      dados.papelEmpresa === 'ADMINISTRADOR' ||
      (dados.papelEmpresa !== 'COLABORADOR' &&
        (dados.nivelAcesso === 'ADMIN' ||
          perms.includes('verificar_email_adm') ||
          (perms.includes('usuarios:gerenciar') && perms.includes('cargos:gerenciar'))));

    const papelInferido: 'PROPRIETARIO' | 'ADMINISTRADOR' | 'COLABORADOR' =
      dados.papelEmpresa || (ehPerfilAdmin ? 'PROPRIETARIO' : 'COLABORADOR');

    const nivelInferido: CargoAtual['nivelAcesso'] =
      dados.nivelAcesso || (ehPerfilAdmin ? 'ADMIN' : 'ATENDENTE');

    const cargoPadraoPorNivel: Record<CargoAtual['nivelAcesso'], string> = {
      ADMIN: papelInferido === 'PROPRIETARIO' ? 'Proprietário' : 'Administrador Geral',
      GERENTE: 'Gerente',
      FARMACEUTICO: 'Farmacêutico',
      OPERADOR_CAIXA: 'Operador de Caixa',
      ATENDENTE: 'Atendente de Balcão',
    };
    const cargoExplicito = (dados.usuario.cargo || dados.usuario.cargoNome || '').trim();
    const cargoOperador = cargoExplicito || cargoPadraoPorNivel[nivelInferido];

    const novoUsuario: UsuarioAuth = {
      id: dados.usuario.id,
      nome: dados.usuario.nome,
      email: dados.usuario.email || `${matSegura.toLowerCase()}@farmapro.demo`,
      cpf: dados.usuario.cpf || '000.000.000-00',
      eResponsavelTecnico: false,
      status: 'ATIVO',
      matricula: matSegura,
      cargoNome: cargoOperador,
    };

    const mesmaFilialAtiva = !dados.filial?.id || dados.filial.id === filialAtiva?.id;
    const novaFilial: FilialDisponivel = {
      id: dados.filial?.id || filialAtiva?.id || '',
      codigoFilial: dados.filial?.codigoFilial || (mesmaFilialAtiva ? filialAtiva?.codigoFilial : '') || '',
      nome: dados.filial?.nome || (mesmaFilialAtiva ? filialAtiva?.nome : '') || 'Filial Ativa',
      eMatriz: true,
      cargoNome: cargoOperador,
    };

    const novoCargo: CargoAtual = {
      id: `cargo-${dados.usuario.id}`,
      nome: cargoOperador,
      nivelAcesso: nivelInferido,
      papelEmpresa: papelInferido,
    };

    const mesmaEmpresaAtiva = !dados.empresa?.id || dados.empresa.id === empresaAtiva?.id;
    const novaEmpresa: EmpresaDisponivel = {
      id: dados.empresa?.id || empresaAtiva?.id || '',
      razaoSocial: dados.empresa?.nomeFantasia || (mesmaEmpresaAtiva ? empresaAtiva?.razaoSocial : undefined) || 'Farmácia FarmaPro',
      nomeFantasia: dados.empresa?.nomeFantasia || (mesmaEmpresaAtiva ? empresaAtiva?.nomeFantasia : undefined) || 'Farmácia FarmaPro',
      cnpj: dados.empresa?.cnpj || (mesmaEmpresaAtiva ? empresaAtiva?.cnpj : '') || '',
      papelEmpresa: papelInferido,
      filiais: [novaFilial],
    };

    setUsuario(novoUsuario);
    setToken(tokenGerado);
    setEmpresaAtiva(novaEmpresa);
    setFilialAtiva(novaFilial);
    setPermissoesEfetivas(perms);
    setCargoAtual(novoCargo);
    setTenant({
      empresaId: novaEmpresa.id,
      filialId: novaFilial.id,
      usuarioId: dados.usuario.id,
    });

    const ehSessaoEstacao = ehRotaEstacao() || dados.escopo === 'ESTACAO';
    if (ehSessaoEstacao) {
      // Estação (F2 Caixa / F3 Balcão): autenticação estritamente volátil em memória da aba (ZERO localStorage/sessionStorage e ZERO merge com Portal)
      const novoOperadorEstacao: OperadorEstacao = {
        id: String(dados.usuario.id),
        nome: String(dados.usuario.nome).trim(),
        matricula: matSegura,
        cargo: cargoOperador,
        cargoNome: cargoOperador,
        papelEmpresa: papelInferido,
        nivelAcesso: nivelInferido,
        filialId: novaFilial.id,
        filialNome: novaFilial.nome,
        filialCodigo: novaFilial.codigoFilial,
        estacao: dados.estacao,
      };
      setOperadorEstacao(novoOperadorEstacao);
      setEstacaoAutenticada(dados.estacao);
      setOrigemPin(true);
      PreVendasApiService.configurarSessao(tokenGerado);
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem(CHAVE_SESSAO_STORAGE);
          sessionStorage.removeItem('farmapro_estacao_isolada');
          sessionStorage.removeItem('farmapro_estacao_desconectada');
        } catch {
          // Ignora indisponibilidade de sessionStorage
        }
      }
      return;
    }

    // Sessão do Portal Administrativo (desbloqueio de tela principal)
    setOperadorEstacao(null);
    setEstacaoAutenticada(null);
    setOrigemPin(false);
    PreVendasApiService.configurarSessao(tokenGerado);
    if (typeof window !== 'undefined') {
      const payload: SessaoOperacionalStorage = {
        token: tokenGerado,
        usuario: novoUsuario,
        filial: novaFilial,
        empresa: novaEmpresa,
        permissoes: perms,
        cargoAtual: novoCargo,
        expiraEm: Date.now() + 8 * 60 * 60 * 1000,
      };
      localStorage.setItem(CHAVE_SESSAO_STORAGE, JSON.stringify(payload));
    }
  };

  const login = async (email: string, _senha: string): Promise<boolean> => {
    setCarregando(true);
    setErroAuth(null);
    try {
      const emailLimpo = email.trim().toLowerCase();
      if (emailLimpo.includes('inativo')) {
        throw new Error('Usuário inativo. Entre em contato com seu gestor.');
      }
      if (emailLimpo.includes('bloqueado')) {
        throw new Error('Acesso bloqueado pelo administrador da farmácia.');
      }

      const u: UsuarioAuth = {
        id: '10000000-0000-4000-8000-000000000001',
        nome: 'Carlos Silva',
        email: emailLimpo,
        cpf: '123.456.789-01',
        eResponsavelTecnico: true,
        status: 'ATIVO',
        matricula: 'CX-001',
        cargoNome: 'Farmacêutico',
      };

      setSessaoOperacional({
        estacao: 'BALCAO',
        usuario: u,
        filial: { id: '11111111-aaaa-4111-a111-aaaaaaaaaaaa', codigoFilial: 'FIL-01', nome: 'Unidade 01 — Centro (Matriz)', eMatriz: true, cargoNome: 'Atendente de Balcão' } as FilialDisponivel,
        empresa: { id: '', razaoSocial: 'Farmácia FarmaPro', nomeFantasia: 'Farmácia FarmaPro', cnpj: '', papelEmpresa: 'COLABORADOR', filiais: [] } as EmpresaDisponivel,
      });

      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha na autenticação';
      setErroAuth(msg);
      return false;
    } finally {
      setCarregando(false);
    }
  };

  const loginPin = async (pin: string, usuarioId: string, identificadorHardware: string): Promise<boolean> => {
    setCarregando(true);
    setErroAuth(null);
    try {
      if (!/^\d{6}$/.test(pin)) {
        throw new Error('O PIN deve conter exatamente 6 dígitos numéricos.');
      }

      const urlPin = PreVendasApiService.construirUrl('/auth/login-pin');
      const res = await fetch(urlPin, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin, usuarioId, identificadorHardware }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.sucesso || !json?.dados) {
        throw new Error(json?.mensagem || 'PIN incorreto ou operador não autorizado.');
      }

      const dadosPin = json.dados;
      const filialFallback =
        filialAtiva && (!dadosPin.filialId || filialAtiva.id === dadosPin.filialId)
          ? filialAtiva
          : { id: dadosPin.filialId || '', nome: 'Filial Ativa', codigoFilial: '' };
      const empresaFallback =
        empresaAtiva && (!dadosPin.empresaId || empresaAtiva.id === dadosPin.empresaId)
          ? { id: empresaAtiva.id, nomeFantasia: empresaAtiva.nomeFantasia, cnpj: empresaAtiva.cnpj }
          : dadosPin.empresaId
            ? { id: dadosPin.empresaId }
            : undefined;
      setSessaoOperacional({
        estacao: dadosPin.estacao === 'CAIXA' ? 'CAIXA' : 'BALCAO',
        escopo: 'ESTACAO',
        accessToken: dadosPin.accessToken,
        papelEmpresa: dadosPin.papelEmpresa,
        nivelAcesso: dadosPin.nivelAcesso,
        usuario: dadosPin.usuario,
        filial: dadosPin.filial || filialFallback,
        empresa: dadosPin.empresa || empresaFallback,
        permissoes: dadosPin.permissoes,
      });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha no login com PIN';
      setErroAuth(msg);
      return false;
    } finally {
      setCarregando(false);
    }
  };

  const selecionarContexto = async (empresaId: string, filialId: string): Promise<boolean> => {
    setCarregando(true);
    try {
      const emp = empresasDisponiveis.find(e => e.id === empresaId);
      if (!emp) throw new Error('Empresa não vinculada ao usuário.');
      const fil = emp.filiais.find(f => f.id === filialId);
      if (!fil) throw new Error('Filial não autorizada para este usuário.');

      setEmpresaAtiva(emp);
      setFilialAtiva(fil);
      setTenant({
        empresaId,
        filialId,
        usuarioId: usuario ? usuario.id : 'anonimo',
      });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao selecionar filial';
      setErroAuth(msg);
      return false;
    } finally {
      setCarregando(false);
    }
  };

  const logout = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(CHAVE_SESSAO_STORAGE);
      localStorage.removeItem('farmapro_auth_token');
      sessionStorage.removeItem('farmapro_verificacao_pendente');
      sessionStorage.clear();
    }
    PreVendasApiService.limparConfiguracaoDeSessao();
    setUsuario(null);
    setToken(null);
    setTenant(null);
    setEmpresaAtiva(null);
    setFilialAtiva(null);
    setCargoAtual(null);
    setPermissoesEfetivas([]);
    setEstacaoAutenticada(null);
    setOperadorEstacao(null);
    setOrigemPin(false);
  };

  const bloquearEstacao = (restaurarPortal = false) => {
    PreVendasApiService.limparConfiguracaoDeSessao();
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem(CHAVE_SESSAO_STORAGE);
        sessionStorage.removeItem('farmapro_estacao_isolada');
        sessionStorage.removeItem('farmapro_estacao_desconectada');
      } catch {
        // Ignora indisponibilidade de sessionStorage
      }
    }
    setEstacaoAutenticada(null);
    setOperadorEstacao(null);
    setOrigemPin(false);

    if (restaurarPortal) {
      const portal = obterSessaoPortalSalva();
      if (portal) {
        PreVendasApiService.configurarSessao(portal.token);
        setUsuario(portal.usuario);
        setToken(portal.token);
        setEmpresaAtiva(portal.empresa || null);
        setFilialAtiva(portal.filial);
        setCargoAtual(portal.cargoAtual || null);
        setPermissoesEfetivas(portal.permissoes || []);
        setTenant(
          portal.empresa?.id
            ? {
                empresaId: portal.empresa.id,
                filialId: portal.filial.id,
                usuarioId: portal.usuario.id,
              }
            : null,
        );
        return;
      }
    }

    setUsuario(null);
    setToken(null);
    setTenant(null);
    setCargoAtual(null);
    setPermissoesEfetivas([]);
    // Mantém empresaAtiva/filialAtiva em memória para reautenticação na estação
  };

  const trocarUsuario = () => {
    if (ehRotaEstacao() || estacaoAutenticada !== null) {
      bloquearEstacao(false);
      return;
    }
    logout();
  };

  const temPermissao = (permissaoId: string): boolean => {
    if (cargoAtual?.papelEmpresa === 'PROPRIETARIO') return true;
    return permissoesEfetivas.includes(permissaoId);
  };

  return (
    <AuthContext.Provider
      value={{
        usuario,
        operadorEstacao,
        token,
        tenant,
        empresaAtiva,
        filialAtiva,
        empresasDisponiveis,
        cargoAtual,
        permissoesEfetivas,
        estacaoAutenticada,
        origemPin,
        autenticado: !!token && !!usuario,
        carregando,
        erroAuth,
        login,
        loginPin,
        setSessaoOperacional,
        selecionarContexto,
        bloquearEstacao,
        trocarUsuario,
        logout,
        temPermissao,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve ser utilizado dentro de um AuthProvider');
  }
  return context;
};
