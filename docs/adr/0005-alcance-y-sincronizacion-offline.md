# ADR 0005: Alcance Operativo, Motor de Precios Compartido y Sincronización del Modo Offline

## Estado
Aceptado

## Fecha
2026-10-28

## Contexto
Los restaurantes en México enfrentan intermitencias frecuentes en su enlace a internet (proveedor ISP, caídas de DNS o microcortes). Si el punto de venta depende al 100% de la nube para cada clic, el mesero no puede tomar comandas y el cajero no puede cobrar ni entregar tickets, deteniendo la operación del salón.

Sin embargo, permitir cualquier operación administrativa o financiera compleja sin conexión (como pagos con terminal bancaria integrada, cancelaciones con PIN de supervisor validado con `bcrypt` en servidor, o cierres ciegos de turno Corte Z) introduciría riesgos graves de fraude, descuadres contables e inconsistencia multi-dispositivo.

## Decisión de Diseño

### 1. Matriz de Alcance Offline (Estricta)

| Operación | Permitido Offline | Comportamiento y Regla de Negocio |
| :--- | :---: | :--- |
| **Ver menú y modificadores** | **SÍ** | Servido desde caché local (`IndexedDB` + Service Worker PWA) con versión de catálogo. |
| **Crear orden y elegir mesa** | **SÍ** | Se genera `clientOrderUuid` (UUID v4) y folio provisional `PROV-<timestamp-corto>`. |
| **Agregar renglones a orden** | **SÍ** | Cada renglón recibe `clientLineUuid` (UUID v4) y se calcula con el motor puro compartido. |
| **Enviar comanda a cocina** | **SÍ** | Encola mutación en el Outbox; si hay ruta LAN al Agente Local de Caja, imprime comanda física. |
| **Cobrar en efectivo** | **SÍ** | Registra pago en efectivo en el Outbox con `Idempotency-Key` única y cierra la cuenta local. |
| **Imprimir ticket de venta** | **SÍ** | Imprime vía Agente Local LAN o `window.print()`, marcando visiblemente `* FOLIO PROVISIONAL OFFLINE *`. |
| **Cancelaciones y descuentos (PIN)** | **NO** | Bloqueado offline; la validación de PIN de supervisor (`bcrypt` + rate-limit) exige servidor en línea. |
| **Cierre de turno (Corte Z)** | **NO** | Bloqueado offline; exige que todas las cajas hayan sincronizado sus órdenes para cuadrar el efectivo teórico. |
| **Pagos con tarjeta o transferencia** | **NO** | Bloqueado offline; requieren confirmación de red/referencia verificable en línea. |
| **Edición de catálogo, personal y reportes** | **NO** | Bloqueado offline; operaciones administrativas requieren conexión directa a PostgreSQL. |
| **Pantalla KDS (Cocina)** | **NO** | Limitación comercial documentada: KDS opera por SSE desde la nube. Sin internet, cocina opera con comandas impresas por LAN. |

### 2. Almacenamiento Local y Límite de Sesión (12 Horas)
1. **IndexedDB (`gastromanager_offline_db`):** Almacena únicamente datos operativos mínimos del tenant activo:
   - `catalog_cache`: categorías, productos disponibles, modificadores, tasa de IVA y `catalogoVersion`.
   - `offline_orders`: órdenes activas o creadas sin conexión.
   - `outbox_mutations`: cola FIFO de mutaciones pendientes de sincronizar.
2. **Limpieza al Cerrar Sesión:** Al ejecutar `logout()`, se invoca `clearOfflineDatabase()` eliminando por completo las tiendas de `IndexedDB` para impedir fugas de información entre turnos o empleados.
3. **Caducidad de Sesión Offline (TTL 12 h):** Al iniciar sesión o validar sesión en línea, se registra `sessionIssuedAt`. Si transcurren más de **12 horas** (duración máxima de un turno operativo) sin revalidar con el servidor, el modo offline bloquea nuevas operaciones y exige reautenticación en línea.

### 3. Motor de Precios Puro Compartido y Verificación en Servidor
1. **Paquete Puro (`@gastromanager/shared-types`):** Se extrae `calcularOrden` junto con una clase decimal exacta basada en `BigInt` (`ExactDecimal`, redondeo `ROUND_HALF_UP` a 2 decimales, sin uso de `Number` para aritmética monetaria). Tanto el cliente web (para totales provisionales offline) como el backend NestJS consumen la misma lógica matemática.
2. **Servidor como Fuente de Verdad e Historial de Precios (`producto_precio_historial`):**
   - Cada cambio de precio en el catálogo incrementa `catalogo_version` y registra una entrada en `producto_precio_historial` con vigencia temporal (`vigente_desde`, `vigente_hasta`).
   - Al sincronizar una orden cobrada en modo offline, el servidor recalcula la orden usando el precio vigente o el precio histórico correspondiente a la versión/fecha en que se tomó la orden.
   - **Regla de Oro Financiera:** Si el servidor no puede reproducir el monto ya cobrado en efectivo al cliente (por ejemplo, discrepancia de precio no registrada en historial), **nunca se modifica en silencio un monto ya cobrado**. La orden se persiste respetando el cobro físico recibido y su estatus pasa a `REQUIERE_REVISION` con el detalle exacto en `motivo_revision` para resolución explícita del gerente.

### 4. Folios Provisionales y Mapeo
- Toda orden creada sin conexión recibe un folio provisional con prefijo `PROV-` (ej. `PROV-8F3A12`).
- El ticket impreso sin conexión muestra la leyenda `* FOLIO PROVISIONAL OFFLINE *`.
- Al sincronizar con el servidor, PostgreSQL asigna el folio consecutivo oficial (`ORD-000123` vía `folio_counters`) y conserva `folio_provisional = 'PROV-8F3A12'` en la tabla `ordenes` para trazabilidad en auditoría y conciliación con el ticket físico entregado al comensal.

### 5. Cola Outbox, Idempotencia y Resolución de Conflictos
1. **Idempotencia por Mutación y Entidad:**
   - Cada mutación en el Outbox incluye un `idempotencyKey` único, `clientOrderUuid` y `clientLineUuid`.
   - El servidor registra cada mutación procesada en `offline_mutaciones` (`UNIQUE (tenant_id, idempotency_key)`). Si el cliente reintenta la misma petición por caída de red a mitad de respuesta, el servidor devuelve el resultado original sin duplicar órdenes, renglones ni pagos.
2. **Reglas de Conflicto:**
   - **Fusión de renglones nuevos (`ADD_ITEMS`):** Si una orden abierta recibió renglones desde dos dispositivos, los renglones con distinto `clientLineUuid` se fusionan sumándose a la orden y recalculando totales.
   - **Orden ya cerrada en el servidor:** Si llegan mutaciones adicionales (`ADD_ITEMS`, `UPDATE_ITEM`, `REGISTRAR_PAGO`) para una orden que ya fue cerrada o cancelada en el servidor, dichas mutaciones no alteran silenciosamente la orden cerrada; la orden o incidencia se marca en `REQUIERE_REVISION` y la mutación retorna estado `REQUIERE_REVISION` hacia la bandeja del gerente.
   - **Mismo renglón editado en dos dispositivos (`UPDATE_ITEM`):** Cada renglón posee un contador `version`. Gana el primer dispositivo en llegar al servidor (`first-write-wins`); el segundo recibe el estado actualizado con una advertencia explícita (`CONFLICTO_RENGLON_GANO_PRIMERO`) que se notifica en interfaz.
   - **Errores permanentes (`409` / `422`):** No bloquean el resto de la cola de otras órdenes; se mueven a la **Bandeja de Pendientes con Problema** visible para el rol de Gerente/Admin.

## Consecuencias y Limitaciones Comerciales
- **KDS en contingencia:** Durante un corte de internet, la pantalla interactiva KDS no recibe eventos SSE de la nube; la cocina opera mediante las comandas impresas por el Agente Local en LAN.
- **Cierre de turno:** El cajero debe esperar a que el indicador de sincronización marque `0 pendientes` (y que el gerente resuelva cualquier orden en `REQUIERE_REVISION`) antes de ejecutar el Corte Z.
