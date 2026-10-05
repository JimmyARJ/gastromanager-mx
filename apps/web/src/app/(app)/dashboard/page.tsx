'use client';

import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { useEffect, useState } from 'react';
import {
  DollarSign,
  ShoppingCart,
  Users,
  Clock,
  TrendingUp,
  Utensils,
} from 'lucide-react';

interface Stats {
  mesasOcupadas: number;
  mesasTotal: number;
  ordenesAbiertas: number;
}

export default function DashboardPage() {
  const { token, user, tenant } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    loadStats();
  }, [token]);

  async function loadStats() {
    try {
      const mesas = await api.operaciones.mesas(token!);
      const ocupadas = mesas.filter((m: any) => m.estado === 'ocupada').length;
      setStats({
        mesasOcupadas: ocupadas,
        mesasTotal: mesas.length,
        ordenesAbiertas: ocupadas, // Aproximacion basica
      });
    } catch (err) {
      console.error('Error cargando stats:', err);
    } finally {
      setLoading(false);
    }
  }

  const hora = new Date().getHours();
  const saludo = hora < 12 ? 'Buenos dias' : hora < 18 ? 'Buenas tardes' : 'Buenas noches';

  return (
    <div style={{ padding: '2rem' }}>
      {/* Header */}
      <div style={{ marginBottom: '2rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.25rem' }}>
          {saludo}, {user?.nombreCompleto?.split(' ')[0]}
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
          {tenant?.nombre} &mdash; {new Date().toLocaleDateString('es-MX', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </p>
      </div>

      {/* Metric cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '1rem',
        marginBottom: '2rem',
      }}>
        <MetricCard
          icon={<Utensils size={20} />}
          label="Mesas ocupadas"
          value={loading ? '...' : `${stats?.mesasOcupadas || 0} / ${stats?.mesasTotal || 0}`}
          color="var(--accent)"
        />
        <MetricCard
          icon={<ShoppingCart size={20} />}
          label="Ordenes abiertas"
          value={loading ? '...' : String(stats?.ordenesAbiertas || 0)}
          color="var(--warning)"
        />
        <MetricCard
          icon={<Users size={20} />}
          label="Tu rol"
          value={user?.rol || '—'}
          color="var(--info)"
        />
        <MetricCard
          icon={<Clock size={20} />}
          label="Hora del servidor"
          value={new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}
          color="var(--success)"
        />
      </div>

      {/* Accesos rapidos */}
      <h2 style={{
        fontSize: '1rem',
        fontWeight: 600,
        marginBottom: '1rem',
        color: 'var(--text-secondary)',
      }}>
        Accesos rapidos
      </h2>
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
        gap: '1rem',
      }}>
        <QuickAction
          href="/comandero"
          icon={<ShoppingCart size={24} />}
          title="Tomar orden"
          description="Ir al comandero para tomar ordenes"
        />
        <QuickAction
          href="/cocina"
          icon={<Utensils size={24} />}
          title="Vista de cocina"
          description="Ver ordenes pendientes en cocina"
        />
        <QuickAction
          href="/configuracion"
          icon={<TrendingUp size={24} />}
          title="Configuracion"
          description="Zonas, mesas, personal y roles"
        />
      </div>
    </div>
  );
}

function MetricCard({ icon, label, value, color }: {
  icon: React.ReactNode;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div className="card" style={{ display: 'flex', alignItems: 'flex-start', gap: '0.875rem' }}>
      <div style={{
        width: '40px',
        height: '40px',
        borderRadius: '10px',
        backgroundColor: `${color}15`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: color,
        flexShrink: 0,
      }}>
        {icon}
      </div>
      <div>
        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
          {label}
        </div>
        <div style={{
          fontSize: '1.25rem',
          fontWeight: 700,
          color: 'var(--text-primary)',
          textTransform: 'capitalize',
        }}>
          {value}
        </div>
      </div>
    </div>
  );
}

function QuickAction({ href, icon, title, description }: {
  href: string;
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <a
      href={href}
      className="card"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '1rem',
        textDecoration: 'none',
        cursor: 'pointer',
        transition: 'border-color 0.15s ease',
      }}
    >
      <div style={{
        width: '48px',
        height: '48px',
        borderRadius: '12px',
        backgroundColor: 'var(--bg-tertiary)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--accent)',
        flexShrink: 0,
      }}>
        {icon}
      </div>
      <div>
        <div style={{ fontWeight: 600, fontSize: '0.9375rem', color: 'var(--text-primary)' }}>
          {title}
        </div>
        <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
          {description}
        </div>
      </div>
    </a>
  );
}
