'use client';

import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { useEffect, useState } from 'react';
import { Users, MapPin, Shield } from 'lucide-react';

export default function ConfiguracionPage() {
  const { token } = useAuth();
  const [tab, setTab] = useState<'zonas' | 'personal' | 'roles'>('zonas');
  const [zonas, setZonas] = useState<any[]>([]);
  const [personal, setPersonal] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    Promise.all([
      api.configuracion.zonas(token),
      api.configuracion.personal(token),
      api.configuracion.roles(token),
    ]).then(([z, p, r]) => {
      setZonas(z);
      setPersonal(p);
      setRoles(r);
      setLoading(false);
    });
  }, [token]);

  const tabs = [
    { key: 'zonas' as const, label: 'Zonas y Mesas', icon: MapPin },
    { key: 'personal' as const, label: 'Personal', icon: Users },
    { key: 'roles' as const, label: 'Roles', icon: Shield },
  ];

  return (
    <div style={{ padding: '1.5rem' }}>
      <h1 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '1.5rem' }}>
        Configuracion
      </h1>

      {/* Tabs */}
      <div style={{
        display: 'flex',
        gap: '0.25rem',
        marginBottom: '1.5rem',
        borderBottom: '1px solid var(--border)',
        paddingBottom: '0',
      }}>
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.625rem 1rem',
              fontSize: '0.8125rem',
              fontWeight: tab === t.key ? 600 : 400,
              color: tab === t.key ? 'var(--accent)' : 'var(--text-secondary)',
              borderBottom: tab === t.key ? '2px solid var(--accent)' : '2px solid transparent',
              background: 'none',
              border: 'none',
              borderBottomWidth: '2px',
              borderBottomStyle: 'solid',
              borderBottomColor: tab === t.key ? 'var(--accent)' : 'transparent',
              cursor: 'pointer',
              marginBottom: '-1px',
            }}
          >
            <t.icon size={16} />
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ color: 'var(--text-muted)' }}>Cargando...</div>
      ) : (
        <>
          {/* Zonas */}
          {tab === 'zonas' && (
            <div>
              {zonas.map((zona) => (
                <div key={zona.id} className="card" style={{ marginBottom: '1rem' }}>
                  <h3 style={{ fontWeight: 600, marginBottom: '0.75rem' }}>{zona.nombre}</h3>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))',
                    gap: '0.5rem',
                  }}>
                    {zona.mesas?.map((mesa: any) => (
                      <div
                        key={mesa.id}
                        style={{
                          padding: '0.5rem',
                          borderRadius: '0.375rem',
                          backgroundColor: 'var(--bg-tertiary)',
                          textAlign: 'center',
                          fontSize: '0.8125rem',
                        }}
                      >
                        <div style={{ fontWeight: 600 }}>{mesa.numeroMesa}</div>
                        <div style={{
                          fontSize: '0.6875rem',
                          color: 'var(--text-muted)',
                        }}>
                          Cap: {mesa.capacidad}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Personal */}
          {tab === 'personal' && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)' }}>
                    {['Nombre', 'Usuario', 'Rol', 'Estado'].map((h) => (
                      <th
                        key={h}
                        style={{
                          padding: '0.75rem 1rem',
                          textAlign: 'left',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          color: 'var(--text-muted)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {personal.map((p: any) => (
                    <tr key={p.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '0.75rem 1rem', fontSize: '0.875rem', fontWeight: 500 }}>
                        {p.nombreCompleto}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                        {p.username}
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <span className="badge" style={{
                          backgroundColor: 'rgba(99, 102, 241, 0.1)',
                          color: 'var(--accent)',
                        }}>
                          {p.rol?.nombre}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <span className="badge" style={{
                          backgroundColor: p.activo
                            ? 'rgba(34, 197, 94, 0.1)'
                            : 'rgba(239, 68, 68, 0.1)',
                          color: p.activo ? 'var(--success)' : 'var(--danger)',
                        }}>
                          {p.activo ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Roles */}
          {tab === 'roles' && (
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              {roles.map((rol: any) => (
                <div key={rol.id} className="card">
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.5rem',
                  }}>
                    <span style={{
                      fontWeight: 600,
                      textTransform: 'capitalize',
                      fontSize: '0.9375rem',
                    }}>
                      {rol.nombre}
                    </span>
                    {rol.esSistema && (
                      <span className="badge" style={{
                        backgroundColor: 'rgba(245, 158, 11, 0.1)',
                        color: 'var(--warning)',
                      }}>
                        Sistema
                      </span>
                    )}
                  </div>
                  <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '0.375rem',
                  }}>
                    {(rol.permisos as string[])?.map((p: string) => (
                      <span
                        key={p}
                        style={{
                          padding: '0.125rem 0.5rem',
                          borderRadius: '0.25rem',
                          backgroundColor: 'var(--bg-tertiary)',
                          fontSize: '0.6875rem',
                          color: 'var(--text-secondary)',
                          fontFamily: 'monospace',
                        }}
                      >
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
