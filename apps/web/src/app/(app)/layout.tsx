'use client';

import { useAuth } from '@/lib/auth-context';
import { api, BillingStatusResponse } from '@/lib/api';
import { useRouter, usePathname } from 'next/navigation';
import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  ClipboardList,
  UtensilsCrossed,
  Settings,
  LogOut,
  ChefHat,
  AlertTriangle,
  Sparkles,
  ShieldAlert,
  Package,
  FileText,
} from 'lucide-react';
import { OfflineStatusBar } from '@/components/offline/offline-status-bar';
import { LegalAcceptanceModal } from '@/components/legal/legal-acceptance-modal';

const navItems = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/comandero', label: 'Comandero', icon: ClipboardList },
  { href: '/cocina', label: 'Cocina', icon: UtensilsCrossed },
  { href: '/inventario', label: 'Inventario', icon: Package },
  { href: '/facturacion', label: 'Facturación', icon: FileText },
  { href: '/configuracion', label: 'Config', icon: Settings },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, tenant, isLoading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [billingStatus, setBillingStatus] = useState<BillingStatusResponse | null>(null);

  const canViewBilling = user?.rol === 'admin' || user?.rol === 'gerente';

  const fetchBilling = useCallback(async () => {
    if (!canViewBilling) return;
    try {
      const status = await api.billing.status();
      setBillingStatus(status);
    } catch {
      // Silencioso si el rol no tiene acceso
    }
  }, [canViewBilling]);

  useEffect(() => {
    if (!isLoading && !user) {
      router.push('/');
    }
  }, [isLoading, user, router]);

  useEffect(() => {
    if (!canViewBilling) return;
    const timer = setTimeout(() => {
      void fetchBilling();
    }, 0);
    const onPaymentRequired = () => {
      void fetchBilling();
    };
    window.addEventListener('billing:payment-required', onPaymentRequired);
    window.addEventListener('billing:updated', onPaymentRequired);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('billing:payment-required', onPaymentRequired);
      window.removeEventListener('billing:updated', onPaymentRequired);
    };
  }, [canViewBilling, fetchBilling]);

  if (isLoading || !user) {
    return (
      <div
        style={{
          height: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'var(--bg-primary)',
        }}
      >
        <div style={{ color: 'var(--text-muted)' }}>Cargando...</div>
      </div>
    );
  }

  const visibleNavItems = navItems.filter((item) => {
    if (user?.rol === 'mesero') {
      if (item.href === '/inventario') return false;
      if (item.href === '/configuracion') return false;
    }
    return true;
  });

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      <aside
        style={{
          width: '220px',
          backgroundColor: 'var(--bg-secondary)',
          borderRight: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            padding: '1.25rem 1rem',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              backgroundColor: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <ChefHat size={20} color="white" />
          </div>
          <div style={{ overflow: 'hidden' }}>
            <div
              style={{
                fontSize: '0.875rem',
                fontWeight: 600,
                color: 'var(--text-primary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {tenant?.nombre || 'GastroManager'}
            </div>
            <div style={{ fontSize: '0.6875rem', color: 'var(--text-muted)' }}>
              {billingStatus ? `Plan ${billingStatus.plan}` : 'v0.2.0'}
            </div>
          </div>
        </div>

        <nav style={{ flex: 1, padding: '0.75rem 0.5rem' }}>
          {visibleNavItems.map((item) => {
            const isActive = pathname === item.href || pathname?.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.625rem 0.75rem',
                  borderRadius: '0.5rem',
                  fontSize: '0.875rem',
                  fontWeight: isActive ? 600 : 400,
                  color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
                  backgroundColor: isActive ? 'rgba(99, 102, 241, 0.1)' : 'transparent',
                  textDecoration: 'none',
                  marginBottom: '0.25rem',
                  transition: 'all 0.15s ease',
                }}
              >
                <item.icon size={18} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div
          style={{
            padding: '0.75rem',
            borderTop: '1px solid var(--border)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.625rem',
              marginBottom: '0.5rem',
            }}
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-tertiary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                flexShrink: 0,
              }}
            >
              {user.nombreCompleto?.charAt(0).toUpperCase() ||
                user.username?.charAt(0).toUpperCase() ||
                '?'}
            </div>
            <div style={{ overflow: 'hidden' }}>
              <div
                style={{
                  fontSize: '0.8125rem',
                  fontWeight: 500,
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {user.nombreCompleto || user.username}
              </div>
              <div
                style={{
                  fontSize: '0.6875rem',
                  color: 'var(--text-muted)',
                  textTransform: 'capitalize',
                }}
              >
                {user.rol}
              </div>
            </div>
          </div>
          <button
            onClick={() => {
              void logout();
            }}
            className="btn btn-secondary"
            style={{
              width: '100%',
              fontSize: '0.8125rem',
              padding: '0.5rem',
            }}
          >
            <LogOut size={14} />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main
        style={{
          flex: 1,
          overflow: 'auto',
          backgroundColor: 'var(--bg-primary)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <OfflineStatusBar />
        <LegalAcceptanceModal />
        {canViewBilling && billingStatus && <SubscriptionBanner status={billingStatus} />}
        <div style={{ flex: 1 }}>{children}</div>
      </main>
    </div>
  );
}

function SubscriptionBanner({ status }: { status: BillingStatusResponse }) {
  if (status.estadoEfectivo === 'ACTIVE') {
    return null;
  }

  if (status.estadoEfectivo === 'TRIALING') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200">
        <div className="flex items-center gap-2">
          <Sparkles size={15} className="text-indigo-400 shrink-0" />
          <span>
            <strong>Prueba gratuita activa ({status.plan}):</strong> Te quedan{' '}
            <strong>{status.diasRestantesTrial} días</strong> de evaluación completa.
          </span>
        </div>
        <Link
          href="/configuracion?tab=billing"
          className="rounded-md bg-indigo-500 px-3 py-1 font-semibold text-white hover:bg-indigo-400 transition-colors"
        >
          Elegir plan y activar
        </Link>
      </div>
    );
  }

  if (status.estadoEfectivo === 'PAST_DUE') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-xs text-amber-200">
        <div className="flex items-center gap-2">
          <AlertTriangle size={15} className="text-amber-400 shrink-0" />
          <span>
            <strong>Pago pendiente (periodo de gracia):</strong> Tu operación sigue activa por{' '}
            <strong>{status.diasRestantesGracia} días más</strong>. Actualiza tu método de pago para
            evitar suspensión.
          </span>
        </div>
        <Link
          href="/configuracion?tab=billing"
          className="rounded-md bg-amber-500 px-3 py-1 font-semibold text-black hover:bg-amber-400 transition-colors"
        >
          Actualizar método de pago
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-500/40 bg-red-500/20 px-4 py-2.5 text-xs text-red-100">
      <div className="flex items-center gap-2">
        <ShieldAlert size={15} className="text-red-400 shrink-0" />
        <span>
          <strong>Suscripción suspendida ({status.estadoEfectivo}):</strong> Puedes cobrar y cerrar
          cuentas abiertas o cerrar turno, pero no abrir nuevas órdenes hasta reactivar tu plan.
        </span>
      </div>
      <Link
        href="/configuracion?tab=billing"
        className="rounded-md bg-red-500 px-3 py-1 font-semibold text-white hover:bg-red-400 transition-colors"
      >
        Reactivar suscripción
      </Link>
    </div>
  );
}
