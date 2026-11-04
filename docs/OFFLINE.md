# Modo Offline y Sincronización Resiliente — GastroManager MX

## 1. Propósito y Alcance Comercial (ADR 0005)
El Modo Offline permite que el restaurante **siga tomando órdenes y cobrando en efectivo cuando se cae la conexión a internet del local**, sincronizando todas las operaciones al recuperar la red sin perder ni duplicar cuentas ni alterar montos ya cobrados al comensal.

### Matriz Comercial: Qué Funciona y Qué No Funciona Sin Internet

| Operación / Módulo | ¿Disponible Offline? | Comportamiento y Justificación |
|---|:---:|---|
| **Ver menú, categorías y modificadores** | ✅ **Sí** | Se lee desde el caché local en IndexedDB (`gm_offline_v1`) y Service Worker (`sw.js`). |
| **Crear orden y asignar mesa / comensales** | ✅ **Sí** | Genera `clientOrderUuid` (UUID v4) y folio provisional `PROV-XXXXXX` en el dispositivo. |
| **Agregar platillos, notas y modificadores** | ✅ **Sí** | Calcula precios con el motor compartido `@gastromanager/shared-types` (`ExactDecimal`) y encola en Outbox. |
| **Enviar ronda a cocina** | ✅ **Sí** | Encola la mutación `ENVIAR_COCINA`; si hay Agente LAN configurado e imprimiendo en red local, envía la comanda. |
| **Cobrar cuenta en Efectivo y cerrar orden** | ✅ **Sí** | Registra el pago en efectivo y el cierre en la cola Outbox; calcula cambio con precisión decimal exacta. |
| **Imprimir ticket de cuenta provisional** | ✅ **Sí** | Imprime el ticket con folio `PROV-...` y leyenda: *"Folio provisional emitido sin conexión; el folio definitivo se asignará al sincronizar"*. |
| **Pantalla de Cocina (KDS)** | ❌ **No** | **Limitación comercial:** El KDS depende del bus SSE del servidor en la nube (`GET /realtime/stream`). Sin internet, la cocina opera con comandas impresas o comunicación directa. |
| **Cancelaciones y Descuentos con PIN de Supervisor** | ❌ **No** | Requieren validación criptográfica (`bcrypt`) contra el servidor y registro inmediato en `audit_log` / reversa de inventario. |
| **Pagos con Tarjeta o Transferencia SPEI** | ❌ **No** | Requieren confirmación bancaria en línea; en modo offline la interfaz de cobro restringe el método exclusivamente a **Efectivo**. |
| **Cierre de Turno (Corte Ciego / Corte Z)** | ❌ **No** | Exige que todas las terminales hayan sincronizado primero su cola Outbox para cuadrar el efectivo esperado en el servidor. |
| **Edición de Catálogo, Inventario, Personal y Reportes** | ❌ **No** | Operaciones administrativas que requieren conexión directa con PostgreSQL. |

---

## 2. Arquitectura en el Cliente (`apps/web`)

### 2.1 PWA y Service Worker (`public/sw.js` + `public/manifest.json`)
- Compatible con **Next.js 14 App Router** sin plugins de Webpack deprecados.
- **Assets estáticos (`/_next/static/*`):** Estrategia *Cache-First*.
- **Navegación de páginas (`/comandero`, `/dashboard`, `/login`):** Estrategia *Network-First* con fallback al App Shell cacheado.
- **API (`/api/*`):** *Network-Only* en el Service Worker; las lecturas/escrituras de datos de negocio se gobiernan explícitamente desde IndexedDB y la cola Outbox para nunca mezclar respuestas de distintos tenants.

### 2.2 Almacenamiento Local Mínimo y Seguridad de Sesión (`src/lib/offline-db.ts`)
- Base de datos IndexedDB `gastromanager_offline_v1` con 4 almacenes:
  1. `session`: Perfil mínimo no sensible (`id`, `nombreCompleto`, `username`, `rol`, `rolId`, `tenant`, `savedAt`, `expiresAt`). **Jamás se almacenan tokens JWT, contraseñas ni hashes de PIN.**
  2. `catalog`: Snapshot de categorías, productos, modificadores, mesas y `catalogoVersion`.
  3. `orders`: Estado local de órdenes creadas o modificadas sin conexión (`PROV-...`).
  4. `outbox`: Cola FIFO persistente de mutaciones pendientes de sincronización.
- **Límite de Turno de 12 Horas (`OFFLINE_SESSION_TTL_MS`):** Toda sesión offline caduca exactamente a las 12 horas desde la última autenticación en línea. Al expirar, un modal bloqueante exige reconectar e iniciar sesión nuevamente.
- **Limpieza Total al Cerrar Sesión:** Invocar `logout()` ejecuta `clearOfflineDatabase()`, vaciando los 4 almacenes de IndexedDB y notificando al Service Worker (`CLEAR_OFFLINE_CACHE`).

---

## 3. Motor de Precios Compartido y Reproducibilidad Histórica

### 3.1 Cálculo Puro (`packages/shared-types/src/pricing.ts`)
- Se extrajo la aritmética financiera a `ExactDecimal` (respaldada por `BigInt` escalado a 6 decimales con redondeo `ROUND_HALF_UP`, idéntico a `Prisma.Decimal`) dentro de `@gastromanager/shared-types`.
- Tanto el backend (`apps/api/src/modules/operaciones/domain/pricing.ts`) como el Comandero web (`apps/web`) utilizan exactamente las mismas fórmulas de IVA incluido (16% en MX: `Base = Total / 1.16`, `IVA = Total - Base`).

### 3.2 Historial de Precios y Protección de Montos Cobrados
- Cuando un administrador modifica el precio de un producto en `PATCH /catalogo/productos/:id`, `CatalogoService` guarda el precio anterior con su ventana de vigencia `[vigente_desde, vigente_hasta)` en la tabla `producto_precio_historial` (protegida con RLS) e incrementa `tenants.catalogo_version`.
- Al sincronizar una orden tomada offline (`POST /operaciones/offline/sync`), el servidor verifica cada `precioUnitarioCobrado` usando `verificarPrecioOfflineReproducible`:
  1. Si coincide con el precio actual del catálogo: **OK**.
  2. Si el catálogo cambió mientras no había internet, pero el precio cobrado coincide con un registro de `producto_precio_historial` vigente en `fechaOrdenOffline` o en la versión de catálogo reportada: **OK (se respeta el precio histórico)**.
  3. Si el precio cobrado **no es reproducible** en el historial: **NUNCA se altera en silencio el monto cobrado al cliente**. El servidor registra el precio cobrado para cuadrar la caja, pero marca la orden con estatus `REQUIERE_REVISION` y detalla la discrepancia en `motivo_revision` para que el gerente la audite y resuelva en la **Bandeja de Problemas Offline**.

---

## 4. Cola Outbox y Reglas de Resolución de Conflictos

Cada mutación encolada lleva un `idempotencyKey` único y el `clientOrderUuid` (o `clientLineUuid` por renglón). `src/lib/offline-sync.ts` sincroniza las mutaciones **en orden secuencial estricto por orden** con backoff exponencial (1 s hasta 30 s, máx. 8 intentos):

1. **Reenvío duplicado de la misma mutación (`Idempotency-Key` ya existente en `offline_mutaciones`):** El servidor devuelve la respuesta almacenada sin duplicar órdenes, renglones ni pagos.
2. **Dos dispositivos agregan renglones distintos a la misma orden (`ADD_ITEMS` con diferente `clientLineUuid`):** Se fusionan ambos conjuntos de renglones y se recalcula el total de la orden.
3. **Dos dispositivos editan el mismo renglón (`UPDATE_ITEM` con `expectedVersion`):** **El primero en llegar gana**. El segundo recibe `estatusMutacion: 'CONFLICTO'` con advertencia explícita al usuario y registro en la Bandeja de Problemas.
4. **Intento de mutar offline una orden que ya fue cerrada o cancelada en el servidor:** Se rechaza la mutación silenciosa, la orden pasa a `REQUIERE_REVISION` y aparece en la **Bandeja de Problemas del Gerente** (`GET /operaciones/offline/pendientes-revision` y `POST /operaciones/offline/ordenes/:id/resolver`).
