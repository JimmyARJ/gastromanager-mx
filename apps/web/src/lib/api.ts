const API_URL = '/api';

export interface AuthUser {
  id?: string;
  sub?: string;
  tenantId?: string;
  nombreCompleto: string;
  username: string;
  rol: string;
  rolId: number;
}

export interface TenantInfo {
  id: string;
  nombre: string;
  slug: string;
}

export interface AuthSessionResponse {
  tenant?: TenantInfo;
  user: AuthUser;
}

export interface Categoria {
  id: number;
  nombre: string;
  color: string | null;
  orden?: number;
  _count?: { productos: number };
}

export interface ModificadorOpcion {
  id: number;
  nombre: string;
  precioExtra: string;
}

export interface ModificadorGrupo {
  id: number;
  nombre: string;
  seleccionMin: number;
  seleccionMax: number;
  opciones: ModificadorOpcion[];
}

export interface Producto {
  id: number;
  nombre: string;
  descripcion?: string | null;
  precio: string;
  categoriaId: number;
  disponible: boolean;
  stockEstimado?: number | null;
  stockStatus?: 'disponible' | 'pocas_piezas' | 'agotado';
}

export interface Zona {
  id: number;
  nombre: string;
  mesas?: Mesa[];
}

export interface Mesa {
  id: number;
  numeroMesa: string;
  capacidad?: number;
  estado: 'disponible' | 'ocupada' | 'reservada' | 'sucia' | string;
  zona?: { id?: number; nombre: string };
}

export interface DetalleOrdenModificadorSnapshot {
  opcionId: number;
  nombre: string;
  precioExtra: string;
}

export interface DetalleOrdenItem {
  id: string;
  productoId: number;
  cantidad: number;
  precioUnitario: string;
  notas?: string | null;
  estado?: 'PENDIENTE' | 'PREPARANDO' | 'LISTO' | 'SERVIDO' | string;
  estadoCocina?: 'pendiente' | 'preparando' | 'listo' | 'entregado' | 'cancelado' | string;
  enviadoACocina?: boolean;
  horaEnviado?: string | null;
  ronda?: number;
  modificadores?: DetalleOrdenModificadorSnapshot[] | null;
  producto?: {
    id: number;
    nombre: string;
    precio?: string;
  };
}

export interface PagoItem {
  id: string;
  monto: string;
  propina: string;
  metodoPago: string;
  referencia?: string | null;
  createdAt?: string;
}

export interface OrdenResponse {
  id: string;
  folio: string;
  mesaId: number | null;
  subtotal: string;
  descuento: string;
  impuestos: string;
  total: string;
  estado: string;
  numComensales: number;
  createdAt: string;
  mesa?: Mesa | null;
  mesero?: { id: string; nombreCompleto: string } | null;
  detalles: DetalleOrdenItem[];
  pagos?: PagoItem[];
}

export interface CreateDetalleInput {
  productoId: number;
  cantidad: number;
  notas?: string;
  ronda?: number;
  modificadorOpcionIds?: number[];
}

export interface CreateOrdenInput {
  mesaId?: number;
  numComensales?: number;
  notasGenerales?: string;
  detalles: CreateDetalleInput[];
}

export interface CreatePagoInput {
  ordenId: number | string;
  monto: number;
  metodoPago: 'efectivo' | 'tarjeta' | 'transferencia';
  referencia?: string;
  propinaMonto?: number;
}

export interface AutorizarDescuentoInput {
  porcentaje?: number;
  montoFijo?: number;
  motivo: string;
  autorizadorUsername?: string;
  autorizadorPin?: string;
}

export interface CancelarOrdenInput {
  motivo: string;
  autorizadorUsername?: string;
  autorizadorPin?: string;
}

export interface RolInfo {
  id: number;
  nombre: string;
  esSistema: boolean;
  permisos: string[];
}

export interface PersonalInfo {
  id: number | string;
  nombreCompleto: string;
  username: string;
  email?: string | null;
  activo: boolean;
  rol?: { id: number; nombre: string };
}

export interface DesgloseZ {
  efectivoTeorico: string;
  efectivoContado: string;
  diferencia: string;
  ventasEfectivo: string;
  ventasTarjeta: string;
  ventasTransferencia: string;
  propinas: string;
  entradasCaja: string;
  salidasCaja: string;
  descuentos: string;
  cancelaciones: number;
}

export interface TurnoInfo {
  id: number;
  estado: string;
  montoApertura: string;
  efectivoContado?: string | null;
  diferencia?: string | null;
  desgloseZ?: DesgloseZ | null;
  openedAt: string;
  closedAt?: string | null;
}

export interface ReporteDiarioResponse {
  fecha: string;
  ventasBrutas: string;
  descuentos: string;
  impuestos: string;
  ventasNetas: string;
  numOrdenes: number;
  ticketPromedio: string;
  propinasTotal: string;
  porMetodoPago: {
    efectivo: string;
    tarjeta: string;
    transferencia: string;
  };
  topProductos: Array<{
    productoId: number;
    nombre: string;
    cantidad: number;
    importe: string;
  }>;
}

export type PlanId = 'ESENCIAL' | 'PRO' | 'ENTERPRISE';
export type BillingInterval = 'mensual' | 'anual';
export type TenantSubscriptionState = 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELED';

export interface PlanDefinitionItem {
  id: PlanId;
  nombre: string;
  descripcion: string;
  autoservicio: boolean;
  limites: {
    maxUsuarios: number;
    maxMesas: number;
  };
  features: {
    inventario: boolean;
    reportes_avanzados: boolean;
  };
}

export interface BillingStatusResponse {
  estadoEfectivo: TenantSubscriptionState;
  plan: PlanId;
  enGracia: boolean;
  diasRestantesTrial: number;
  diasRestantesGracia: number;
  trialEndsAt: string | null;
  graceUntil: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  limites: {
    maxUsuarios: number;
    maxMesas: number;
  };
  features: {
    inventario: boolean;
    reportes_avanzados: boolean;
  };
  intervalo: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  uso: {
    usuariosActivos: number;
    mesasActivas: number;
  };
  catalogoPlanes: PlanDefinitionItem[];
}

export interface OnboardingStatusResponse {
  menuConfigurado: boolean;
  mesasConfiguradas: boolean;
  personalConfigurado: boolean;
  primerTurnoAbierto: boolean;
  primerCobroRegistrado: boolean;
  conteos: {
    categorias: number;
    productos: number;
    mesas: number;
    personal: number;
    turnos: number;
    pagos: number;
  };
  completadoPct: number;
}

export type UnidadMedida = 'kg' | 'g' | 'lt' | 'ml' | 'pza';

export interface InsumoItem {
  id: number;
  nombre: string;
  unidadMedida: UnidadMedida;
  stockActual: string;
  stockMinimo: string;
  costoUnitario: string;
  costoPromedio: string;
  activo: boolean;
  bajoMinimo: boolean;
  bajoStock: boolean;
  valorInventario: string;
}

export interface ProveedorItem {
  id: number;
  nombre: string;
  rfc: string | null;
  contacto: string | null;
  telefono: string | null;
  email: string | null;
  activo: boolean;
}

export interface CompraDetalleItem {
  id: number;
  insumoId: number;
  cantidad: string;
  costoUnitario: string;
  subtotal: string;
  insumo?: {
    id: number;
    nombre: string;
    unidadMedida: UnidadMedida;
  };
}

export interface CompraItem {
  id: number;
  proveedorId: number | null;
  proveedor?: ProveedorItem | null;
  folioFactura: string | null;
  fechaCompra: string;
  total: string;
  notas: string | null;
  detalles: CompraDetalleItem[];
}

export interface RecetaIngredienteItem {
  insumoId: number;
  nombreInsumo: string;
  unidadMedida: UnidadMedida;
  cantidadRequerida: string;
  mermaEsperadaPct: string;
  cantidadEfectiva: string;
  costoPromedioInsumo: string;
  costoLinea: string;
}

export interface RecetaProductoResponse {
  productoId: number;
  nombreProducto: string;
  precioVenta: string;
  precioSinIva: string;
  costoReceta: string;
  margenBruto: string;
  foodCostPct: string;
  ingredientes: RecetaIngredienteItem[];
}

export interface ReporteInventarioCostosResponse {
  rango: {
    desde: string;
    hasta: string;
  };
  valorTotalInventario: string;
  insumosBajoMinimo: Array<{
    id: number;
    nombre: string;
    unidadMedida: UnidadMedida;
    stockActual: string;
    stockMinimo: string;
    deficit: string;
  }>;
  consumoPorInsumo: Array<{
    insumoId: number;
    nombre: string;
    unidadMedida: UnidadMedida;
    cantidad: string;
    costoTotal: string;
  }>;
  mermasPorMotivo: Array<{
    insumoNombre: string;
    motivo: string;
    cantidad: string;
    costoTotal: string;
  }>;
  foodCost: {
    ventasSinIvaGlobal: string;
    costoTeoricoGlobal: string;
    foodCostGlobalPct: string;
    porProducto: Array<{
      productoId: number;
      nombre: string;
      unidadesVendidas: number;
      ventasSinIva: string;
      costoTeorico: string;
      foodCostPct: string;
    }>;
  };
  variacionesConteo: Array<{
    insumoId: number;
    nombre: string;
    unidadMedida: UnidadMedida;
    diferenciaCantidad: string;
    costoVariacion: string;
    fecha: string;
  }>;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
}

export interface ImpresoraItem {
  id: number;
  nombre: string;
  tipo: 'cocina' | 'barra' | 'caja' | string;
  conexion: 'red' | 'usb' | 'simulador' | string;
  ipAddress: string | null;
  puerto: number | null;
  usbDispositivo: string | null;
  anchoMm: number;
  esPredeterminada: boolean;
  activa: boolean;
  estadoConexion: 'ONLINE' | 'OFFLINE' | 'ERROR' | 'desconectada' | string;
  ultimoHeartbeat: string | null;
  categorias?: Array<{ id: number; nombre: string }>;
}

export interface RuteoEstacionesResponse {
  impresionAutoComanda: boolean;
  impresoras: ImpresoraItem[];
  categorias: Array<
    Categoria & {
      impresoraId?: number | null;
      impresora?: ImpresoraItem | null;
    }
  >;
}

export interface PrintJobItem {
  id: string;
  impresoraId: number;
  tipo: 'COMANDA' | 'TICKET' | 'CORTE' | 'PRUEBA' | string;
  referencia: string;
  ordenId: string | null;
  ronda: number | null;
  turnoId: number | null;
  estado: 'PENDIENTE' | 'IMPRIMIENDO' | 'OK' | 'ERROR' | string;
  intentos: number;
  error: string | null;
  esReimpresion: boolean;
  payload: Record<string, unknown>;
  createdAt: string;
  impresora?: {
    id: number;
    nombre: string;
    tipo: string;
    anchoMm: number;
    conexion: string;
  };
}

export interface PrintAgentItem {
  id: string;
  nombre: string;
  estado: 'PENDIENTE_EMPAREJAR' | 'ACTIVO' | 'REVOCADO' | string;
  version: string | null;
  ultimoSeen: string | null;
  pairingExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmparejamientoAgenteResponse {
  id: string;
  nombre: string;
  estado: string;
  codigo: string;
  expiraEn: string;
}

export interface SyncOfflineMutationInput {
  idempotencyKey: string;
  clientOrderUuid: string;
  folioProvisional?: string;
  type:
    | 'CREATE_ORDEN'
    | 'ADD_ITEMS'
    | 'UPDATE_ITEM'
    | 'ENVIAR_COCINA'
    | 'REGISTRAR_PAGO'
    | 'CERRAR_ORDEN';
  catalogoVersion?: number;
  fechaOrdenOffline?: string;
  mesaId?: number;
  numComensales?: number;
  detalles?: Array<{
    clientLineUuid: string;
    productoId: number;
    cantidad: number;
    precioUnitarioCobrado?: string;
    notas?: string;
    modificadorOpcionIds?: number[];
    expectedVersion?: number;
  }>;
  pago?: {
    monto: number;
    metodoPago: string;
    propinaMonto?: number;
    referencia?: string;
  };
}

export interface SyncOfflineMutationResponse {
  ok: boolean;
  idempotencyKey: string;
  clientOrderUuid: string;
  folioProvisional: string | null;
  serverOrderId: string | null;
  serverFolio: string | null;
  estatusOrden: string | null;
  estatusMutacion: 'APLICADA' | 'REQUIERE_REVISION' | 'CONFLICTO';
  advertencia: string | null;
  motivoRevision: string | null;
  total: string;
}

export interface OrdenRevisionItem {
  id: string;
  folio: string;
  folioProvisional: string | null;
  clientUuid: string | null;
  estatus: string;
  motivoRevision: string | null;
  subtotal: string;
  impuestos: string;
  total: string;
  totalPagado: string;
  mesa: string;
  mesero: string;
  createdAt: string;
  detalles: Array<{
    id: string;
    nombre: string;
    cantidad: number;
    precioUnitario: string;
  }>;
}

export interface PendientesRevisionResponse {
  ordenes: OrdenRevisionItem[];
  mutacionesConflicto: Array<{
    id: string;
    idempotencyKey: string;
    clientOrdenUuid: string | null;
    ordenId: string | null;
    tipo: string;
    estatus: string;
    advertencia: string | null;
    createdAt: string;
  }>;
}

export interface ApiErrorPayload {
  mensaje?: string;
  message?: string;
  codigo?: string | number;
  code?: string;
  estadoEfectivo?: TenantSubscriptionState;
  recurso?: string;
  actual?: number;
  maximo?: number;
  plan?: PlanId;
  funcion?: string;
  planRequerido?: PlanId;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  payload: ApiErrorPayload;

  constructor(message: string, status: number, payload: ApiErrorPayload) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = payload.code || (typeof payload.codigo === 'string' ? payload.codigo : undefined);
    this.payload = payload;
  }
}

async function request<T>(endpoint: string, opts: RequestOptions = {}, retries = 1): Promise<T> {
  const { method = 'GET', body, headers: customHeaders } = opts;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
    headers['Idempotency-Key'] = crypto.randomUUID();
  }

  if (customHeaders) {
    Object.assign(headers, customHeaders);
  }

  const doFetch = async () =>
    fetch(`${API_URL}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'include',
    });

  let res = await doFetch();

  if (res.status === 401 && retries > 0) {
    const refreshRes = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (refreshRes.ok) {
      res = await doFetch();
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('auth:unauthorized'));
    }
  } else if (res.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('auth:unauthorized'));
  }

  if (!res.ok) {
    const error: ApiErrorPayload = await res.json().catch(() => ({ mensaje: 'Error de red' }));

    if (res.status === 402) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('billing:payment-required', { detail: error }));
      }
      if (error.code === 'SUSCRIPCION_VENCIDA') {
        throw new ApiError(
          error.message ||
            'Tu suscripción está vencida o suspendida. Reactívala en Plan y Facturación para continuar operando.',
          402,
          error,
        );
      }
      if (error.code === 'LIMITE_DEL_PLAN') {
        throw new ApiError(
          error.message ||
            `Has alcanzado el límite de ${error.recurso ?? 'recursos'} (${error.actual ?? 0}/${error.maximo ?? 0}) de tu plan ${error.plan ?? ''}.`,
          402,
          error,
        );
      }
      if (error.code === 'FUNCION_NO_INCLUIDA') {
        throw new ApiError(
          error.message ||
            `La función '${error.funcion ?? ''}' requiere el plan ${error.planRequerido ?? 'PRO'}.`,
          402,
          error,
        );
      }
    }

    if (res.status === 403) {
      throw new ApiError(
        error.mensaje || 'Permisos insuficientes para esta acción (403)',
        403,
        error,
      );
    }
    throw new ApiError(error.mensaje || error.message || `Error ${res.status}`, res.status, error);
  }

  return (await res.json()) as T;
}

export const api = {
  auth: {
    login: (data: { slug: string; username: string; password: string }) =>
      request<AuthSessionResponse>('/auth/login', { method: 'POST', body: data }),
    loginPin: (data: { slug: string; username: string; pin: string }) =>
      request<AuthSessionResponse>('/auth/pin', { method: 'POST', body: data }),
    logout: () => request<{ message: string }>('/auth/logout', { method: 'POST' }),
    me: () => request<AuthUser>('/auth/me'),
  },
  catalogo: {
    categorias: () => request<Categoria[]>('/catalogo/categorias'),
    productos: (categoriaId?: number) =>
      request<Producto[]>(`/catalogo/productos${categoriaId ? `?categoriaId=${categoriaId}` : ''}`),
    modificadores: () => request<ModificadorGrupo[]>('/catalogo/modificadores'),
  },
  operaciones: {
    mesas: () => request<Mesa[]>('/operaciones/mesas'),
    ordenesActivas: () => request<OrdenResponse[]>('/operaciones/ordenes-activas'),
    updateMesa: (id: number, estado: string) =>
      request<Mesa>(`/operaciones/mesas/${id}`, { method: 'PATCH', body: { estado } }),
    crearOrden: (data: CreateOrdenInput) =>
      request<OrdenResponse>('/operaciones/ordenes', { method: 'POST', body: data }),
    getOrden: (id: string) => request<OrdenResponse>(`/operaciones/ordenes/${id}`),
    ordenesMesa: (mesaId: number) =>
      request<OrdenResponse[]>(`/operaciones/ordenes/mesa/${mesaId}`),
    addItems: (ordenId: string, detalles: CreateDetalleInput[]) =>
      request<OrdenResponse>(`/operaciones/ordenes/${ordenId}/items`, {
        method: 'POST',
        body: { detalles },
      }),
    enviarCocina: (ordenId: string) =>
      request<{
        message: string;
        itemsEnviados?: number;
        ronda?: number;
      }>(`/operaciones/ordenes/${ordenId}/enviar-cocina`, {
        method: 'POST',
      }),
    descuentoOrden: (ordenId: string, data: AutorizarDescuentoInput) =>
      request<OrdenResponse>(`/operaciones/ordenes/${ordenId}/descuento`, {
        method: 'POST',
        body: data,
      }),
    cancelarOrden: (ordenId: string, data: CancelarOrdenInput) =>
      request<OrdenResponse>(`/operaciones/ordenes/${ordenId}/cancelar`, {
        method: 'POST',
        body: data,
      }),
    cerrarOrden: (ordenId: string) =>
      request<OrdenResponse>(`/operaciones/ordenes/${ordenId}/cerrar`, { method: 'POST' }),
    registrarPago: (data: CreatePagoInput) =>
      request<PagoItem>('/operaciones/pagos', { method: 'POST', body: data }),
    syncOffline: (data: SyncOfflineMutationInput) =>
      request<SyncOfflineMutationResponse>('/operaciones/offline/sync', {
        method: 'POST',
        body: data,
        headers: { 'Idempotency-Key': data.idempotencyKey },
      }),
    pendientesRevision: () =>
      request<PendientesRevisionResponse>('/operaciones/offline/pendientes-revision'),
    resolverRevision: (
      ordenId: string,
      data: {
        accion: 'APROBAR_COBRO_OFFLINE' | 'AJUSTAR_CATALOGO';
        notasGerente: string;
      },
    ) =>
      request<OrdenResponse>(`/operaciones/offline/ordenes/${ordenId}/resolver`, {
        method: 'POST',
        body: data,
      }),
  },
  cocina: {
    tickets: () => request<OrdenResponse[]>('/cocina/tickets'),
    pendientes: () => request<OrdenResponse[]>('/cocina/tickets'),
    actualizarEstado: (detalleId: string, estado: string) =>
      request<DetalleOrdenItem>(`/cocina/detalles/${detalleId}/estado`, {
        method: 'PATCH',
        body: { estado },
      }),
    bumpRonda: (ordenId: string, ronda: number) =>
      request<{ bumped: number }>(`/cocina/tickets/${ordenId}/rondas/${ronda}/bump`, {
        method: 'POST',
      }),
  },
  configuracion: {
    zonas: () => request<Zona[]>('/configuracion/zonas'),
    crearZona: (data: { nombre: string; orden?: number }) =>
      request<Zona>('/configuracion/zonas', {
        method: 'POST',
        body: data,
      }),
    eliminarZona: (id: number) =>
      request<{ id: number }>(`/configuracion/zonas/${id}`, {
        method: 'DELETE',
      }),
    mesas: () => request<Mesa[]>('/configuracion/mesas'),
    crearMesa: (data: { numeroMesa: string; zonaId: number; capacidad?: number }) =>
      request<Mesa>('/configuracion/mesas', {
        method: 'POST',
        body: data,
      }),
    eliminarMesa: (id: number) =>
      request<{ id: number }>(`/configuracion/mesas/${id}`, {
        method: 'DELETE',
      }),
    roles: () => request<RolInfo[]>('/configuracion/roles'),
    personal: () => request<PersonalInfo[]>('/configuracion/personal'),
    crearPersonal: (data: {
      nombreCompleto: string;
      username: string;
      password: string;
      rolId: number;
      pin?: string;
      email?: string;
    }) =>
      request<PersonalInfo>('/configuracion/personal', {
        method: 'POST',
        body: data,
      }),
    actualizarPersonal: (
      id: number | string,
      data: {
        nombreCompleto?: string;
        username?: string;
        password?: string;
        rolId?: number;
        pin?: string;
        activo?: boolean;
        email?: string;
      },
    ) =>
      request<PersonalInfo>(`/configuracion/personal/${id}`, {
        method: 'PATCH',
        body: data,
      }),
    eliminarPersonal: (id: number | string) =>
      request<{ id: number }>(`/configuracion/personal/${id}`, {
        method: 'DELETE',
      }),
    turnos: {
      abrir: (montoApertura: number) =>
        request<TurnoInfo>('/configuracion/turnos/abrir', {
          method: 'POST',
          body: { montoApertura },
        }),
      movimientoCaja: (
        turnoId: number,
        data: { tipo: 'entrada' | 'salida'; monto: number; concepto: string },
      ) =>
        request<unknown>(`/configuracion/turnos/${turnoId}/movimientos`, {
          method: 'POST',
          body: data,
        }),
      cerrar: (turnoId: number, efectivoContado: number, forzar = false, motivo?: string) =>
        request<TurnoInfo>(`/configuracion/turnos/${turnoId}/cerrar`, {
          method: 'POST',
          body: {
            efectivoFisico: efectivoContado,
            efectivoContado,
            forzar,
            motivoForzado: motivo,
          },
        }),
      activo: () => request<TurnoInfo | null>('/configuracion/turnos/activo'),
    },
    reportes: {
      diario: (fecha?: string) =>
        request<ReporteDiarioResponse>(
          `/configuracion/reportes/diario${fecha ? `?fecha=${encodeURIComponent(fecha)}` : ''}`,
        ),
    },
  },
  billing: {
    status: () => request<BillingStatusResponse>('/billing/status'),
    checkout: (data: { plan: 'ESENCIAL' | 'PRO'; intervalo: BillingInterval }) =>
      request<{ url: string; sessionId: string }>('/billing/checkout', {
        method: 'POST',
        body: data,
      }),
    portal: () =>
      request<{ url: string }>('/billing/portal', {
        method: 'POST',
      }),
  },
  onboarding: {
    status: () => request<OnboardingStatusResponse>('/onboarding/status'),
  },
  inventario: {
    insumos: (soloStockBajo = false) =>
      request<InsumoItem[]>(`/inventario/insumos${soloStockBajo ? '?soloStockBajo=true' : ''}`),
    crearInsumo: (data: {
      nombre: string;
      unidadMedida: UnidadMedida;
      stockMinimo?: string;
      stockInicial?: string;
      costoUnitario?: string;
    }) =>
      request<InsumoItem>('/inventario/insumos', {
        method: 'POST',
        body: data,
      }),
    actualizarInsumo: (id: number, data: { stockMinimo?: string }) =>
      request<InsumoItem>(`/inventario/insumos/${id}`, {
        method: 'PATCH',
        body: data,
      }),
    importarCsv: (csvContent: string, aplicar = true) =>
      request<{
        preview: boolean;
        validos: Array<{
          linea: number;
          nombre: string;
          unidadMedida: UnidadMedida;
          stockMinimo: string;
          costoUnitario: string;
          stockInicial: string;
        }>;
        errores: Array<{ linea: number; mensaje: string }>;
        insertados: number;
      }>('/inventario/insumos/import-csv', {
        method: 'POST',
        body: { csvContent, aplicar },
      }),
    proveedores: () => request<ProveedorItem[]>('/inventario/proveedores'),
    crearProveedor: (data: {
      nombre: string;
      rfc?: string;
      contacto?: string;
      telefono?: string;
      email?: string;
    }) =>
      request<ProveedorItem>('/inventario/proveedores', {
        method: 'POST',
        body: data,
      }),
    compras: () => request<CompraItem[]>('/inventario/compras'),
    registrarCompra: (data: {
      proveedorId?: number;
      folioFactura?: string;
      notas?: string;
      detalles: Array<{
        insumoId: number;
        cantidad: string;
        costoUnitario: string;
      }>;
    }) =>
      request<CompraItem>('/inventario/compras', {
        method: 'POST',
        body: data,
      }),
    registrarMerma: (data: { insumoId: number; cantidad: string; motivo: string }) =>
      request<unknown>('/inventario/mermas', {
        method: 'POST',
        body: data,
      }),
    registrarAjuste: (data: { insumoId: number; cantidad: string; motivo: string }) =>
      request<unknown>('/inventario/ajustes', {
        method: 'POST',
        body: data,
      }),
    registrarConteoFisico: (data: {
      motivo?: string;
      items: Array<{
        insumoId: number;
        stockContado: string;
      }>;
    }) =>
      request<{
        loteId: string;
        ajustesAplicados: number;
        movimientos: Array<{
          insumoId: number;
          delta: string;
          stockResultante: string;
        }>;
      }>('/inventario/conteo-fisico', {
        method: 'POST',
        body: data,
      }),
    getReceta: (productoId: number) =>
      request<RecetaProductoResponse>(`/inventario/recetas/producto/${productoId}`),
    upsertReceta: (
      productoId: number,
      ingredientes: Array<{
        insumoId: number;
        cantidadRequerida: string;
        mermaEsperadaPct?: string;
      }>,
    ) =>
      request<RecetaProductoResponse>(`/inventario/recetas/producto/${productoId}`, {
        method: 'PUT',
        body: { ingredientes },
      }),
    reportes: (desde?: string, hasta?: string) => {
      const params = new URLSearchParams();
      if (desde) params.set('desde', desde);
      if (hasta) params.set('hasta', hasta);
      const qs = params.toString();
      return request<ReporteInventarioCostosResponse>(`/inventario/reportes${qs ? `?${qs}` : ''}`);
    },
  },
  impresion: {
    impresoras: () => request<ImpresoraItem[]>('/impresion/impresoras'),
    crearImpresora: (data: {
      nombre: string;
      tipo: 'cocina' | 'barra' | 'caja';
      conexion?: 'red' | 'usb' | 'simulador';
      ipAddress?: string;
      puerto?: number;
      usbDispositivo?: string;
      anchoMm?: 58 | 80;
      esPredeterminada?: boolean;
      activa?: boolean;
    }) =>
      request<ImpresoraItem>('/impresion/impresoras', {
        method: 'POST',
        body: data,
      }),
    actualizarImpresora: (
      id: number,
      data: {
        nombre?: string;
        tipo?: 'cocina' | 'barra' | 'caja';
        conexion?: 'red' | 'usb' | 'simulador';
        ipAddress?: string | null;
        puerto?: number;
        usbDispositivo?: string | null;
        anchoMm?: 58 | 80;
        esPredeterminada?: boolean;
        activa?: boolean;
      },
    ) =>
      request<ImpresoraItem>(`/impresion/impresoras/${id}`, {
        method: 'PATCH',
        body: data,
      }),
    eliminarImpresora: (id: number) =>
      request<{ deleted: boolean; id: number }>(`/impresion/impresoras/${id}`, {
        method: 'DELETE',
      }),
    ruteo: () => request<RuteoEstacionesResponse>('/impresion/ruteo'),
    actualizarRuteo: (data: {
      impresionAutoComanda?: boolean;
      asignaciones?: Array<{ categoriaId: number; impresoraId: number | null }>;
    }) =>
      request<RuteoEstacionesResponse>('/impresion/ruteo', {
        method: 'PUT',
        body: data,
      }),
    jobs: (estado?: string) =>
      request<PrintJobItem[]>(
        `/impresion/jobs${estado ? `?estado=${encodeURIComponent(estado)}` : ''}`,
      ),
    pruebaImpresora: (impresoraId: number) =>
      request<PrintJobItem>(`/impresion/jobs/prueba/${impresoraId}`, {
        method: 'POST',
      }),
    imprimirTicket: (ordenId: string | number) =>
      request<PrintJobItem>(`/impresion/jobs/ticket/${ordenId}`, {
        method: 'POST',
      }),
    imprimirCorte: (turnoId: number) =>
      request<PrintJobItem>(`/impresion/jobs/corte/${turnoId}`, {
        method: 'POST',
      }),
    reimprimir: (data: {
      tipo: 'COMANDA' | 'TICKET' | 'CORTE';
      ordenId?: number;
      ronda?: number;
      turnoId?: number;
      impresoraId?: number;
      motivo?: string;
    }) =>
      request<PrintJobItem | PrintJobItem[]>('/impresion/jobs/reimprimir', {
        method: 'POST',
        body: data,
      }),
    agentes: () => request<PrintAgentItem[]>('/impresion/agentes'),
    crearEmparejamientoAgente: (nombre: string) =>
      request<EmparejamientoAgenteResponse>('/impresion/agentes/emparejamiento', {
        method: 'POST',
        body: { nombre },
      }),
    revocarAgente: (id: string) =>
      request<{ id: string; nombre: string; estado: string }>(`/impresion/agentes/${id}/revocar`, {
        method: 'POST',
      }),
  },
  legal: {
    estado: () =>
      request<{
        requiereAceptacion: boolean;
        vigentes: Array<{
          id: number;
          tipo: string;
          version: string;
          titulo: string;
          resumen: string;
        }>;
        pendientes: Array<{
          id: number;
          tipo: string;
          version: string;
          titulo: string;
          resumen: string;
        }>;
      }>('/legal/estado'),
    aceptar: (documentos?: Array<{ tipo: string; version: string }>) =>
      request<{ requiereAceptacion: boolean }>('/legal/aceptar', {
        method: 'POST',
        body: documentos ? { documentos } : {},
      }),
  },
  facturacion: {
    catalogos: (catalogo?: string) =>
      request<Record<string, Array<{ clave: string; descripcion: string }>>>(
        `/facturacion/catalogos${catalogo ? `?catalogo=${encodeURIComponent(catalogo)}` : ''}`,
      ),
    emisor: () =>
      request<{
        id: number;
        rfc: string;
        razonSocial: string;
        regimenFiscal: string;
        codigoPostal: string;
        serie: string;
        siguienteFolio: number;
        serieGlobal: string;
        siguienteFolioGlobal: number;
        periodicidadGlobal: '01' | '02' | '03' | '04';
        plazoAutofacturaModo: 'FIN_MES' | 'DIAS_NATURALES';
        plazoAutofacturaDias: number | null;
        claveProdServDefault: string;
        claveUnidadDefault: string;
        objetoImpDefault: '01' | '02' | '03';
        csdModoCustodia: string;
        csdCargado: boolean;
        csdNoCertificado: string | null;
      } | null>('/facturacion/emisor'),
    guardarEmisor: (data: Record<string, unknown>) =>
      request<Record<string, unknown>>('/facturacion/emisor', { method: 'PUT', body: data }),
    cargarCsd: (data: {
      cerBase64: string;
      keyBase64: string;
      csdPassword: string;
      noCertificado?: string;
    }) =>
      request<Record<string, unknown>>('/facturacion/emisor/csd', { method: 'POST', body: data }),
    actualizarProductosMasivo: (
      items: Array<{
        productoId: number;
        claveProdServ: string;
        claveUnidad: string;
        objetoImp: '01' | '02' | '03';
      }>,
    ) =>
      request<{ actualizados: number }>('/facturacion/productos/datos-fiscales/masivo', {
        method: 'PATCH',
        body: { items },
      }),
    clientes: (search?: string) =>
      request<
        Array<{
          id: number;
          rfc: string;
          razonSocial: string;
          regimenFiscal: string;
          usoCfdi: string;
          codigoPostal: string;
          correo: string;
        }>
      >(`/facturacion/clientes${search ? `?search=${encodeURIComponent(search)}` : ''}`),
    guardarCliente: (data: {
      rfc: string;
      razonSocial: string;
      regimenFiscal: string;
      usoCfdi: string;
      codigoPostal: string;
      correo?: string;
    }) => request<unknown>('/facturacion/clientes', { method: 'POST', body: data }),
    emitirOrden: (
      ordenId: string | number,
      data: {
        rfc: string;
        nombre: string;
        codigoPostal: string;
        regimenFiscal: string;
        usoCfdi: string;
        correo?: string;
        guardarCliente?: boolean;
      },
    ) =>
      request<{
        id: string;
        estado: string;
        serie: string;
        folioFiscal: number;
        uuidFiscal: string | null;
        total: string;
        ultimoErrorMensaje?: string | null;
      }>(`/facturacion/ordenes/${ordenId}/emitir`, { method: 'POST', body: data }),
    qrOrden: (ordenId: string | number) =>
      request<{ token: string; url: string }>(`/facturacion/ordenes/${ordenId}/qr-token`),
    cfdis: (filtros?: { estado?: string; rfc?: string; desde?: string; hasta?: string }) => {
      const p = new URLSearchParams();
      if (filtros?.estado) p.set('estado', filtros.estado);
      if (filtros?.rfc) p.set('rfc', filtros.rfc);
      if (filtros?.desde) p.set('desde', filtros.desde);
      if (filtros?.hasta) p.set('hasta', filtros.hasta);
      const qs = p.toString();
      return request<
        Array<{
          id: string;
          ordenId: string | null;
          tipo: string;
          estado: string;
          serie: string;
          folioFiscal: number;
          uuidFiscal: string | null;
          formaPago: string;
          receptorRfc: string;
          receptorNombre: string;
          total: string;
          intentos: number;
          ultimoErrorCodigo: string | null;
          ultimoErrorMensaje: string | null;
          motivoCancelacion: string | null;
          fechaTimbrado: string | null;
          createdAt: string;
        }>
      >(`/facturacion/cfdis${qs ? `?${qs}` : ''}`);
    },
    reintentarCfdi: (id: string) =>
      request<unknown>(`/facturacion/cfdis/${id}/reintentar`, { method: 'POST' }),
    cancelarCfdi: (
      id: string,
      data: { motivo: '01' | '02' | '03' | '04'; folioSustitucion?: string; notas?: string },
    ) =>
      request<{ mensaje: string; requiereAceptacionReceptor: boolean }>(
        `/facturacion/cfdis/${id}/cancelar`,
        { method: 'POST', body: data },
      ),
    estatusSat: (id: string) =>
      request<{
        uuidFiscal: string;
        estadoLocal: string;
        sat: { estado: string; esCancelable: string; estatusCancelacion: string | null };
      }>(`/facturacion/cfdis/${id}/estatus-sat`),
    conciliarGlobal: (fechaInicio: string, fechaFin: string) =>
      request<{
        ordenesCobradasCount: number;
        ordenesIndividualesCount: number;
        ordenesEnGlobalCount: number;
        ordenesPendientesCount: number;
        totalVentasCobradas: string;
        totalFacturadoIndividual: string;
        totalFacturadoGlobal: string;
        totalPendienteGlobal: string;
        cuadreExacto: boolean;
      }>(
        `/facturacion/global/conciliacion?fechaInicio=${encodeURIComponent(fechaInicio)}&fechaFin=${encodeURIComponent(fechaFin)}`,
      ),
    emitirGlobal: (data: {
      periodicidad: '01' | '02' | '03' | '04';
      mes: string;
      anio: number;
      fechaInicio: string;
      fechaFin: string;
    }) =>
      request<{ ordenesIncluidas: number; cfdi: { uuidFiscal: string | null; total: string } }>(
        '/facturacion/global/emitir',
        { method: 'POST', body: data },
      ),
    xmlUrl: (id: string) => `${API_URL}/facturacion/cfdis/${id}/xml`,
    pdfUrl: (id: string) => `${API_URL}/facturacion/cfdis/${id}/pdf`,
    exportZipUrl: (anio: number, mes: string) =>
      `${API_URL}/facturacion/exportacion/mensual?anio=${anio}&mes=${encodeURIComponent(mes)}`,
  },
};
