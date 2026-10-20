'use client';

import { useAuth } from '@/lib/auth-context';
import { api, ReporteDiarioResponse } from '@/lib/api';
import { useEffect, useState, useCallback, ReactNode } from 'react';
import Link from 'next/link';
import {
  ShoppingCart,
  Users,
  Settings,
  UtensilsCrossed,
  LayoutGrid,
  ChevronRight,
  TrendingUp,
} from 'lucide-react';
import { cn, formatMXN } from '@/lib/utils';

interface Stats {
  mesasOcupadas: number;
  mesasTotal: number;
  ordenesAbiertas: number;
  reporteHoy: ReporteDiarioResponse | null;
}

export default function DashboardPage() {
  const { user, tenant } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStats = useCallback(async () => {
    if (!user) return;
    try {
      const [mesas, reporteHoy] = await Promise.all([
        api.operaciones.mesas(),
        api.configuracion.reportes.diario().catch(() => null),
      ]);
      const ocupadas = mesas.filter((m) => m.estado === 'ocupada').length;
      setStats({
        mesasOcupadas: ocupadas,
        mesasTotal: mesas.length,
        ordenesAbiertas: ocupadas,
        reporteHoy,
      });
    } catch {
      // Ignorar si no tiene permisos de lectura en algún recurso
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadStats(); }, 0);
    return () => clearTimeout(timer);
  }, [loadStats]);

  const hora = new Date().getHours();
  const saludo = hora < 12 ? 'Buenos días' : hora < 18 ? 'Buenas tardes' : 'Buenas noches';

  return (
    <div className="min-h-screen bg-background p-4 sm:p-6 lg:p-10 animate-in fade-in duration-500">
      <div className="mb-10 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            {saludo}, {user?.nombreCompleto?.split(' ')[0]}
          </h1>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
            <span className="flex h-5 items-center rounded-md bg-white/10 px-2 font-medium text-white ring-1 ring-white/20">
              {tenant?.nombre || 'GastroManager MX'}
            </span>
            <span>
              {new Date().toLocaleDateString('es-MX', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </span>
          </p>
        </div>
      </div>

      <div className="mb-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          icon={<LayoutGrid size={22} />}
          label="Mesas Ocupadas"
          value={loading ? '-' : `${stats?.mesasOcupadas ?? 0} / ${stats?.mesasTotal ?? 0}`}
          color="text-blue-400"
          bg="bg-blue-400/10"
          ring="ring-blue-400/20"
          loading={loading}
        />
        <MetricCard
          icon={<ShoppingCart size={22} />}
          label="Órdenes Abiertas"
          value={loading ? '-' : String(stats?.ordenesAbiertas || 0)}
          color="text-orange-400"
          bg="bg-orange-400/10"
          ring="ring-orange-400/20"
          loading={loading}
        />
        <MetricCard
          icon={<TrendingUp size={22} />}
          label="Ventas Netas Hoy"
          value={
            loading
              ? '-'
              : stats?.reporteHoy
                ? formatMXN(stats.reporteHoy.ventasNetas)
                : 'Óptimo'
          }
          color="text-green-400"
          bg="bg-green-400/10"
          ring="ring-green-400/20"
          loading={loading}
        />
        <MetricCard
          icon={<Users size={22} />}
          label="Tu Rol Activo"
          value={user?.rol || '—'}
          color="text-purple-400"
          bg="bg-purple-400/10"
          ring="ring-purple-400/20"
          loading={loading}
          capitalize
        />
      </div>

      <div className="mb-6">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">Accesos Rápidos</h2>
        <p className="text-sm text-muted-foreground mb-6">
          Navega a los módulos principales del sistema
        </p>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <QuickAction
            href="/comandero"
            icon={<ShoppingCart size={28} strokeWidth={1.5} />}
            title="Comandero (POS)"
            description="Apertura de mesas, toma de órdenes y cobro."
            color="group-hover:text-blue-400"
          />
          <QuickAction
            href="/cocina"
            icon={<UtensilsCrossed size={28} strokeWidth={1.5} />}
            title="Kitchen Display (KDS)"
            description="Pantalla en tiempo real para preparación en cocina."
            color="group-hover:text-orange-400"
          />
          <QuickAction
            href="/configuracion"
            icon={<Settings size={28} strokeWidth={1.5} />}
            title="Configuración y Turnos"
            description="Apertura/cierre de caja (Corte Z), zonas y personal."
            color="group-hover:text-purple-400"
          />
        </div>
      </div>
    </div>
  );
}

interface MetricCardProps {
  icon: ReactNode;
  label: string;
  value: string;
  color: string;
  bg: string;
  ring: string;
  loading: boolean;
  capitalize?: boolean;
}

function MetricCard({ icon, label, value, color, bg, ring, loading, capitalize }: MetricCardProps) {
  return (
    <div className="glass-panel relative overflow-hidden rounded-2xl p-5 transition-all hover:bg-white/5">
      <div className="flex items-start justify-between">
        <div
          className={cn(
            'flex h-12 w-12 items-center justify-center rounded-xl ring-1',
            bg,
            color,
            ring,
          )}
        >
          {icon}
        </div>
      </div>
      <div className="mt-4">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        {loading ? (
          <div className="mt-2 h-8 w-16 animate-pulse rounded bg-white/10" />
        ) : (
          <h3 className={cn('mt-1 text-2xl font-bold text-foreground', capitalize && 'capitalize')}>
            {value}
          </h3>
        )}
      </div>
    </div>
  );
}

interface QuickActionProps {
  href: string;
  icon: ReactNode;
  title: string;
  description: string;
  color: string;
}

function QuickAction({ href, icon, title, description, color }: QuickActionProps) {
  return (
    <Link
      href={href}
      className="group touch-action glass-panel relative flex flex-col justify-between overflow-hidden rounded-2xl p-6 transition-all hover:border-white/20 hover:bg-white/5 hover:shadow-glass"
    >
      <div className="mb-4 flex items-center justify-between">
        <div
          className={cn(
            'flex h-12 w-12 items-center justify-center rounded-xl bg-black/40 text-muted-foreground ring-1 ring-white/10 transition-colors',
            color,
          )}
        >
          {icon}
        </div>
        <ChevronRight
          size={20}
          className="text-muted-foreground opacity-0 transition-all group-hover:translate-x-1 group-hover:opacity-100"
        />
      </div>
      <div>
        <h3 className="font-semibold text-foreground">{title}</h3>
        <p className="mt-1 text-sm text-muted-foreground leading-snug">{description}</p>
      </div>
    </Link>
  );
}
