// lib/api.ts — Cliente HTTP con Credenciales y CSRF

const API_URL = '/api'; // Gracias a los rewrites, todo pasa por el mismo dominio

interface RequestOptions {
  method?: string;
  body?: any;
}

async function request<T>(endpoint: string, opts: RequestOptions = {}, retries = 1): Promise<T> {
  const { method = 'GET', body } = opts;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
    headers['Idempotency-Key'] = crypto.randomUUID();
  }

  const doFetch = async () => fetch(`${API_URL}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'include'
  });

  let res = await doFetch();

  if (res.status === 401 && retries > 0) {
    // Intentar refrescar la sesión
    const refreshRes = await fetch(`${API_URL}/auth/refresh`, { method: 'POST', credentials: 'include' });
    if (refreshRes.ok) {
      res = await doFetch();
    } else {
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('auth:unauthorized'));
    }
  } else if (res.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('auth:unauthorized'));
  }

  if (!res.ok) {
    const error = await res.json().catch(() => ({ mensaje: 'Error de red' }));
    if (res.status === 403) throw new Error('Permisos insuficientes para esta acción (403)');
    throw new Error(error.mensaje || error.message || `Error ${res.status}`);
  }

  return res.json();
}

export const api = {
  auth: {
    login: (data: { slug: string; username: string; password: string }) =>
      request<{ tenant: any; user: any }>('/auth/login', { method: 'POST', body: data }),
    loginPin: (data: { slug: string; username: string; pin: string }) =>
      request<{ tenant: any; user: any }>('/auth/pin', { method: 'POST', body: data }),
    logout: () => request<{ message: string }>('/auth/logout', { method: 'POST' }),
    me: () => request<any>('/auth/me'),
  },
  catalogo: {
    categorias: () => request<any[]>('/catalogo/categorias'),
    productos: (categoriaId?: number) =>
      request<any[]>(`/catalogo/productos${categoriaId ? `?categoriaId=${categoriaId}` : ''}`),
    modificadores: () => request<any[]>('/catalogo/modificadores'),
  },
  operaciones: {
    mesas: () => request<any[]>('/operaciones/mesas'),
    updateMesa: (id: number, estado: string) =>
      request<any>(`/operaciones/mesas/${id}`, { method: 'PATCH', body: { estado } }),
    crearOrden: (data: any) => request<any>('/operaciones/ordenes', { method: 'POST', body: data }),
    getOrden: (id: string) => request<any>(`/operaciones/ordenes/${id}`),
    ordenesMesa: (mesaId: number) => request<any[]>(`/operaciones/ordenes/mesa/${mesaId}`),
    addItems: (ordenId: string, detalles: any[]) =>
      request<any>(`/operaciones/ordenes/${ordenId}/items`, { method: 'POST', body: { detalles } }),
    cerrarOrden: (ordenId: string) => request<any>(`/operaciones/ordenes/${ordenId}/cerrar`, { method: 'POST' }),
    registrarPago: (data: any) => request<any>('/operaciones/pagos', { method: 'POST', body: data }),
  },
  configuracion: {
    zonas: () => request<any[]>('/configuracion/zonas'),
    roles: () => request<any[]>('/configuracion/roles'),
    personal: () => request<any[]>('/configuracion/personal'),
    turnos: {
      abrir: (montoApertura: number) => request<any>('/configuracion/turnos/abrir', { method: 'POST', body: { montoApertura } }),
      cerrar: (turnoId: number) => request<any>(`/configuracion/turnos/${turnoId}/cerrar`, { method: 'POST' }),
      activo: () => request<any>('/configuracion/turnos/activo'),
    },
  },
};
