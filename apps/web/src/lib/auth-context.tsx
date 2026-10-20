'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import { api, AuthUser, TenantInfo } from './api';
import { useRouter } from 'next/navigation';

interface AuthContextType {
  user: AuthUser | null;
  tenant: TenantInfo | null;
  isLoading: boolean;
  login: (slug: string, username: string, pass: string) => Promise<void>;
  loginPin: (slug: string, username: string, pin: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // Ignorar errores de red al cerrar sesión
    }
    setUser(null);
    setTenant(null);
    router.push('/');
  }, [router]);

  const verifySession = useCallback(async () => {
    try {
      const userData = await api.auth.me();
      setUser(userData);
    } catch {
      setUser(null);
      setTenant(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { void verifySession(); }, 0);

    const handleUnauthorized = () => {
      void logout();
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => { clearTimeout(timer); window.removeEventListener('auth:unauthorized', handleUnauthorized); };
  }, [verifySession, logout]);

  const login = async (slug: string, username: string, pass: string) => {
    const data = await api.auth.login({ slug, username, password: pass });
    setUser(data.user);
    if (data.tenant) setTenant(data.tenant);
  };

  const loginPin = async (slug: string, username: string, pin: string) => {
    const data = await api.auth.loginPin({ slug, username, pin });
    setUser(data.user);
    if (data.tenant) setTenant(data.tenant);
  };

  return (
    <AuthContext.Provider value={{ user, tenant, isLoading, login, loginPin, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return context;
};
