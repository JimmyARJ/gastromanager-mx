# GastroManager MX — Línea Base Sprint 3 (Impresión y Offline)

## 1. Estado Inicial del Repositorio
- Main y ramas previas verificadas en verde; existen reportes de Sprint 0, 1 y 2.
- Suite de pruebas unitarias (35/35) y E2E operativas; cero BOM y TypeScript estricto.

## 2. Modelo de Impresión Existente
- **Prisma:** Modelo `Impresora` (`nombre`, `tipo`, `ipAddress`, `puerto`, `activa`) con RLS forzado. Relación 1:N con `Categoria.impresoraId`.
- **Frontend:** `TicketImpreso` (`ticket.tsx`) usa `@media print` a 80mm. Falta renderizado de comanda de cocina, corte de turno y slot para QR.
- **Flujo Cocina:** `OperacionesService.enviarCocina` sella `ronda`, descuenta inventario y emite SSE `NUEVA_COMANDA`. No hay despacho a hardware térmico.

## 3. Bus en Tiempo Real (SSE)
- `RealtimeService` maneja `Subject<RealtimeEvent>` aislado por `tenantId` en `/realtime/stream` (protegido por JWT y `ordenes:ver`).
- Idóneo para notificar jobs de impresión a agentes locales cuando hay conexión a internet.

## 4. Endpoints Tocados por Modo Offline
- **Lectura / Cache Local (IndexedDB/CacheStorage):**
  - `GET /catalogo/categorias`, `GET /catalogo/productos`, `GET /catalogo/modificadores`
  - `GET /operaciones/mesas`, `GET /configuracion/zonas`, `GET /auth/me`
- **Mutaciones en Cola Offline (Outbox con UUID / Idempotencia):**
  - `POST /operaciones/ordenes`, `POST /operaciones/ordenes/:id/items`
  - `POST /operaciones/ordenes/:id/enviar-cocina`
  - `PATCH /operaciones/mesas/:id`
  - `POST /operaciones/pagos` (efectivo con `idempotency_key`), `POST /operaciones/ordenes/:id/cerrar`

## 5. Retos Críticos de Arquitectura
- **Impresión Térmica:** Navegadores bloquean TCP 9100 directo y llamadas HTTP LAN desde HTTPS (contenido mixto). Requiere agente local o relay LAN con TLS/WebSocket.
- **Offline Sync:** Consistencia de folios (generación local temporal vs definitiva), resolución de conflictos y reintentos sin duplicidad.
