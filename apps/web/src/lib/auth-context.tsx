'use client';

import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { api } from './api';
import { useRouter } from 'next/navigation';

interface AuthContextType {
  user: any | null;
  tenant: any | null;
  isLoading: boolean;
  login: (slug: string, username: string, pass: string) => Promise<void>;
  loginPin: (slug: string, username: string, pin: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<any | null>(null);
  const [tenant, setTenant] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  const verifySession = async () => {
    try {
      const userData = await api.auth.me();
      setUser(userData);
      // Aqui idealmente traeriamos el tenant tambien, pero por ahora lo dejamos simple.
      setIsLoading(false);
    } catch {
      setUser(null);
      setTenant(null);
      setIsLoading(false);
    }
  };

  useEffect(() => {
    verifySession();

    const handleUnauthorized = () => {
      logout();
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, []);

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

  const logout = async () => {
    try { await api.auth.logout(); } catch (e) {}
    setUser(null);
    setTenant(null);
    router.push('/');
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
