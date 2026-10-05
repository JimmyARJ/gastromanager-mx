import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/lib/auth-context';
import './globals.css';

// 1. Carga optimizada de fuente (Next.js intercepta y cachea la fuente)
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans', // Enlaza con Tailwind var(--font-sans)
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'GastroManager MX',
  description: 'Sistema de gestión de clase mundial para restaurantes',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // suppressHydrationWarning evita warnings de plugins de Chrome
    <html lang="es" className={`${inter.variable} antialiased`} suppressHydrationWarning>
      <body className="min-h-screen bg-background font-sans text-foreground">
        {/* Proveedor de Sesión */}
        <AuthProvider>
          {children}
        </AuthProvider>

        {/* 
          Sistema de Notificaciones Elegant: 
          'sonner' es el estándar actual. Aparecen abajo a la derecha.
          Ajustamos los colores para que combinen con nuestro tema Obsidiana.
        */}
        <Toaster 
          position="bottom-right" 
          toastOptions={{
            className: 'glass border-white/10 text-foreground',
            descriptionClassName: 'text-muted-foreground',
          }} 
        />
      </body>
    </html>
  );
}
