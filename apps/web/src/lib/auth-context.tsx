'use client';

import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { api } from '@/lib/api';

interface User {
  id: number;
  nombreCompleto: string;
  username: string;
  rol: string;
}

interface Tenant {
  id: string;
  nombre: string;
  slug: string;
}

interface AuthState {
  token: string | null;
  user: User | null;
  tenant: Tenant | null;
  isLoading: boolean;
}

interface AuthContextType extends AuthState {
  login: (slug: string, username: string, password: string) => Promise<void>;
  loginPin: (slug: string, username: string, pin: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    token: null,
    user: null,
    tenant: null,
    isLoading: true,
  });

  // Recuperar sesiÃƒÂ³n al cargar
  useEffect(() => {
    const saved = localStorage.getItem('gm_session');
    if (saved) {
      try {
        const session = JSON.parse(saved);
        setState({ ...session, isLoading: false });
      } catch {
        localStorage.removeItem('gm_session');
        setState((s) => ({ ...s, isLoading: false }));
      }
    } else {
      setState((s) => ({ ...s, isLoading: false }));
    }
  }, []);

  const saveSession = useCallback((token: string, user: User, tenant: Tenant) => {
    const session = { token, user, tenant };
    localStorage.setItem('gm_session', JSON.stringify(session));
    setState({ ...session, isLoading: false });
  }, []);

  const login = useCallback(async (slug: string, username: string, password: string) => {
    const res = await api.auth.login({ slug, username, password });
    saveSession(res.token, res.user, res.tenant);
  }, [saveSession]);

  const loginPin = useCallback(async (slug: string, pin: string) => {
    const res = await api.auth.loginPin({ slug, username, pin });
    saveSession(res.token, res.user, res.tenant);
  }, [saveSession]);

  const logout = useCallback(() => {
    localStorage.removeItem('gm_session');
    setState({ token: null, user: null, tenant: null, isLoading: false });
  }, []);

  return (
    <AuthContext.Provider value={{ ...state, login, loginPin, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
