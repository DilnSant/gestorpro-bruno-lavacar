import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { Database } from '../lib/database.types';

export type AppRole = 'platform_admin' | 'company_admin' | 'staff';

export type Empresa = Pick<
  Database['public']['Tables']['Company']['Row'],
  | 'id'
  | 'name'
  | 'logo_storage_key'
  | 'logo_url'
  | 'primary_color'
  | 'slogan'
  | 'phone'
  | 'email'
  | 'address'
  | 'city_state'
  | 'website'
  | 'instagram'
  | 'facebook'
  | 'status'
  | 'deleted_at'
>;

export type Usuario = {
  id: string;
  email: string;
  name: string;
  role: AppRole;
  company_id: string | null;
  company: Empresa | null;
};

export type ContextoEmpresa = {
  user: Usuario | null;
  recoveryUserId: string | null;
  isLoading: boolean;
  authError: string | null;
  selectedCompanyId: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  selectCompanyForPlatformAdmin: (companyId: string | null) => void;
};

const CompanyContext = createContext<ContextoEmpresa | undefined>(undefined);

const EMPRESA_COLUNAS =
  'id,name,logo_storage_key,logo_url,primary_color,slogan,phone,email,address,city_state,website,instagram,facebook,status,deleted_at';

function mensagemErro(erro: unknown) {
  if (erro instanceof Error) {
    if (erro.message === 'Invalid login credentials') return 'E-mail ou senha inválidos.';
    return erro.message;
  }
  return 'Não foi possível concluir a autenticação.';
}

async function carregarUsuario(authUser: User): Promise<Usuario | null> {
  const { data: perfil, error: erroPerfil } = await supabase
    .from('profiles')
    .select('id,display_name,role,company_id,is_active')
    .eq('id', authUser.id)
    .maybeSingle();

  if (erroPerfil) throw erroPerfil;
  if (!perfil || !perfil.is_active) return null;
  if (perfil.role !== 'platform_admin' && !perfil.company_id) return null;

  let company: Empresa | null = null;
  if (perfil.company_id) {
    const { data, error } = await supabase
      .from('Company')
      .select(EMPRESA_COLUNAS)
      .eq('id', perfil.company_id)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    if (data.status !== 'active' || data.deleted_at) return null;
    company = data;
  }

  return {
    id: authUser.id,
    email: authUser.email ?? '',
    name: perfil.display_name,
    role: perfil.role,
    company_id: perfil.company_id,
    company,
  };
}

function aplicarEmpresa(empresa: Empresa | null) {
  if (typeof document === 'undefined') return;
  if (empresa?.primary_color) {
    document.documentElement.style.setProperty('--primary-color', empresa.primary_color);
  } else {
    document.documentElement.style.removeProperty('--primary-color');
  }
}

export const CompanyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<Usuario | null>(null);
  const [recoveryUserId, setRecoveryUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let generation = 0;
    let authEvents = 0;

    const restoreSession = async (authUser: User | null, currentGeneration: number) => {
      if (!authUser) {
        if (!active || currentGeneration !== generation) return;
        setUser(null);
        setSelectedCompanyId(null);
        setAuthError(null);
        aplicarEmpresa(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const nextUser = await carregarUsuario(authUser);
        if (!active || currentGeneration !== generation) return;
        if (!nextUser) {
          setUser(null);
          setSelectedCompanyId(null);
          setAuthError('Esta conta não está provisionada ou a empresa está pendente, inativa ou arquivada.');
          aplicarEmpresa(null);
          return;
        }
        setUser(nextUser);
        setSelectedCompanyId(null);
        setAuthError(null);
        aplicarEmpresa(nextUser.company);
      } catch (error) {
        if (!active || currentGeneration !== generation) return;
        setUser(null);
        setSelectedCompanyId(null);
        setAuthError(mensagemErro(error));
        aplicarEmpresa(null);
      } finally {
        if (active && currentGeneration === generation) setIsLoading(false);
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        authEvents += 1;
        generation += 1;
        const authUserId = session?.user?.id;
        setRecoveryUserId(typeof authUserId === 'string' && authUserId.length > 0 ? authUserId : null);
        setUser(null);
        setSelectedCompanyId(null);
        setAuthError(null);
        aplicarEmpresa(null);
        setIsLoading(false);
        return;
      }
      authEvents += 1;
      generation += 1;
      setRecoveryUserId(null);
      void restoreSession(session?.user ?? null, generation);
    });

    const initialAuthEvents = authEvents;
    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active || initialAuthEvents !== authEvents) return;
        generation += 1;
        if (error) {
          setUser(null);
          setRecoveryUserId(null);
          setSelectedCompanyId(null);
          setAuthError(mensagemErro(error));
          aplicarEmpresa(null);
          setIsLoading(false);
          return;
        }
        void restoreSession(data.session?.user ?? null, generation);
      })
      .catch((error: unknown) => {
        if (!active || initialAuthEvents !== authEvents) return;
        setUser(null);
        setRecoveryUserId(null);
        setSelectedCompanyId(null);
        setAuthError(mensagemErro(error));
        aplicarEmpresa(null);
        setIsLoading(false);
      });

    return () => {
      active = false;
      generation += 1;
      subscription.unsubscribe();
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setIsLoading(true);
    setAuthError(null);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!data.user) throw new Error('O Supabase Auth não retornou o usuário autenticado.');

      const nextUser = await carregarUsuario(data.user);
      if (!nextUser) {
        await supabase.auth.signOut();
        throw new Error('Esta conta não está provisionada ou a empresa está pendente, inativa ou arquivada.');
      }
      setUser(nextUser);
      setRecoveryUserId(null);
      setSelectedCompanyId(null);
      setAuthError(null);
      aplicarEmpresa(nextUser.company);
    } catch (error) {
      const message = mensagemErro(error);
      setUser(null);
      setRecoveryUserId(null);
      setSelectedCompanyId(null);
      setAuthError(message);
      aplicarEmpresa(null);
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      const message = mensagemErro(error);
      setAuthError(message);
      throw new Error(message);
    }
    setUser(null);
    setRecoveryUserId(null);
    setSelectedCompanyId(null);
    setAuthError(null);
    aplicarEmpresa(null);
  }, []);

  const selectCompanyForPlatformAdmin = useCallback(
    (companyId: string | null) => {
      if (user?.role !== 'platform_admin') return;
      setSelectedCompanyId(companyId);
    },
    [user?.role],
  );

  return (
    <CompanyContext.Provider
      value={{
        user,
        recoveryUserId,
        isLoading,
        authError,
        selectedCompanyId,
        login,
        logout,
        selectCompanyForPlatformAdmin,
      }}
    >
      {children}
    </CompanyContext.Provider>
  );
};

export const useCompany = () => {
  const contexto = useContext(CompanyContext);
  if (contexto === undefined) {
    throw new Error('useCompany precisa estar dentro de um CompanyProvider');
  }
  return contexto;
};
