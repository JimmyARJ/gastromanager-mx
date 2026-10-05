'use client';

import { useAuth } from '@/lib/auth-context';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ChefHat, Lock, User, Store, Eye, EyeOff, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export default function LoginPage() {
  const { token, isLoading, login } = useAuth();
  const router = useRouter();

  const [slug, setSlug] = useState('tacos-el-patron');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isLoading && token) {
      router.push('/dashboard');
    }
  }, [isLoading, token, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      await login(slug, username, password);
      // El Toaster elegante que instalamos en el Paso 1
      toast.success('Sesión iniciada correctamente');
      router.push('/dashboard');
    } catch (err: any) {
      toast.error(err.message || 'Credenciales incorrectas');
    } finally {
      setLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 sm:p-8">
      {/* 
        El contenedor principal. En pantallas grandes tiene un ancho fijo, 
        está perfectamente centrado, sin bordes toscos. 
      */}
      <div className="w-full max-w-[380px] animate-in fade-in zoom-in-95 duration-500">
        
        {/* Branding Area */}
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-glass-sm ring-1 ring-white/10">
            <ChefHat size={28} className="text-black" strokeWidth={1.5} />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            GastroManager
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Acceso al espacio de trabajo
          </p>
        </div>

        {/* 
          Formulario con Glassmorphism.
          Nota el uso de .glass-panel definido en globals.css 
        */}
        <form onSubmit={handleSubmit} className="glass-panel rounded-2xl p-6 shadow-glass sm:p-8">
          <div className="space-y-4">
            
            {/* Input: Restaurante */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Espacio de trabajo (Slug)
              </label>
              <div className="relative">
                <Store className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
                <input
                  type="text"
                  placeholder="ej. tacos-el-patron"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-white/20 focus:outline-none focus:ring-1 focus:ring-white/20 transition-all"
                  required
                />
              </div>
            </div>

            {/* Input: Usuario */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Usuario
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
                <input
                  type="text"
                  placeholder="Tu nombre de usuario"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-white/20 focus:outline-none focus:ring-1 focus:ring-white/20 transition-all"
                  required
                />
              </div>
            </div>

            {/* Input: Contraseña */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-muted-foreground">
                  Contraseña
                </label>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
                <input
                  type={showPass ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-9 pr-10 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-white/20 focus:outline-none focus:ring-1 focus:ring-white/20 transition-all font-mono"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPass ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
                </button>
              </div>
            </div>

            {/* 
              Botón de Acción Premium.
              Usa .touch-action para la sensación táctil y cambio de colores alto contraste. 
            */}
            <button
              type="submit"
              disabled={loading}
              className="touch-action mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                  <span>Autenticando...</span>
                </>
              ) : (
                'Iniciar Sesión'
              )}
            </button>
          </div>
        </form>

        {/* Footer info */}
        <p className="mt-8 text-center text-xs text-muted-foreground">
          GastroManager MX &copy; {new Date().getFullYear()}
        </p>
      </div>
    </div>
  );
}
