import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/lib/auth-context';
import { PwaRegister } from '@/components/offline/pwa-register';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'GastroManager MX',
  description: 'Sistema de gestión de clase mundial para restaurantes',
  manifest: '/manifest.json',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={`${inter.variable} antialiased`} suppressHydrationWarning>
      <body className="min-h-screen bg-background font-sans text-foreground">
        <PwaRegister />
        <AuthProvider>
          {children}
        </AuthProvider>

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
