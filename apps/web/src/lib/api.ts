// lib/api.ts — Cliente HTTP (Idempotencia y Manejo de Errores)

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

interface RequestOptions {
  method?: string;
  body?: any;
  token?: string;
}

async function request<T>(endpoint: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, token } = opts;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (token) headers['Authorization'] = `Bearer ${token}`;

  // Inyectar Idempotency-Key para mutaciones
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
    headers['Idempotency-Key'] = crypto.randomUUID();
  }

  const res = await fetch(`${API_URL}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    if (res.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('auth:unauthorized'));
    }
    const error = await res.json().catch(() => ({ mensaje: 'Error de red' }));
    if (res.status === 403) throw new Error('Permisos insuficientes para esta acción (403)');
    throw new Error(error.mensaje || error.message || `Error ${res.status}`);
  }

  return res.json();
}

export const api = {
  auth: {
    login: (data: { slug: string; username: string; password: string }) =>
      request<{ token: string; tenant: any; user: any }>('/auth/login', { method: 'POST', body: data }),
    loginPin: (data: { slug: string; username: string; pin: string }) =>
      request<{ token: string; tenant: any; user: any }>('/auth/pin', { method: 'POST', body: data }),
    me: (token: string) => request<any>('/auth/me', { token }),
  },
  catalogo: {
    categorias: (token: string) => request<any[]>('/catalogo/categorias', { token }),
    productos: (token: string, categoriaId?: number) =>
      request<any[]>(`/catalogo/productos${categoriaId ? `?categoriaId=${categoriaId}` : ''}`, { token }),
    modificadores: (token: string) => request<any[]>('/catalogo/modificadores', { token }),
  },
  operaciones: {
    mesas: (token: string) => request<any[]>('/operaciones/mesas', { token }),
    updateMesa: (token: string, id: number, estado: string) =>
      request<any>(`/operaciones/mesas/${id}`, { method: 'PATCH', token, body: { estado } }),
    crearOrden: (token: string, data: any) =>
      request<any>('/operaciones/ordenes', { method: 'POST', token, body: data }),
    getOrden: (token: string, id: string) => request<any>(`/operaciones/ordenes/${id}`, { token }),
    ordenesMesa: (token: string, mesaId: number) => request<any[]>(`/operaciones/ordenes/mesa/${mesaId}`, { token }),
    addItems: (token: string, ordenId: string, detalles: any[]) =>
      request<any>(`/operaciones/ordenes/${ordenId}/items`, { method: 'POST', token, body: { detalles } }),
    cerrarOrden: (token: string, ordenId: string) =>
      request<any>(`/operaciones/ordenes/${ordenId}/cerrar`, { method: 'POST', token }),
    registrarPago: (token: string, data: any) =>
      request<any>('/operaciones/pagos', { method: 'POST', token, body: data }),
  },
  configuracion: {
    zonas: (token: string) => request<any[]>('/configuracion/zonas', { token }),
    roles: (token: string) => request<any[]>('/configuracion/roles', { token }),
    personal: (token: string) => request<any[]>('/configuracion/personal', { token }),
    turnos: {
      abrir: (token: string, montoApertura: number) =>
        request<any>('/configuracion/turnos/abrir', { method: 'POST', token, body: { montoApertura } }),
      cerrar: (token: string, turnoId: number) =>
        request<any>(`/configuracion/turnos/${turnoId}/cerrar`, { method: 'POST', token }),
      activo: (token: string) => request<any>('/configuracion/turnos/activo', { token }),
    },
  },
};
