# Sistema de Impresión Térmica ESC/POS — GastroManager MX

## 1. Visión General y Arquitectura (ADR 0004)
Los navegadores web modernos en HTTPS no pueden abrir sockets TCP crudos (puerto `9100`) hacia impresoras térmicas de red ni realizar peticiones `http://` a IPs privadas de la LAN sin chocar con las políticas de **Mixed Content** y **Private Network Access (PNA)**.

Para garantizar operación continua en cocina, barra y caja (con o sin tablets Android/iPad), GastroManager MX implementa la **Arquitectura A (Agente Local en PC de Caja + Cola Transaccional en Nube + Respaldo en Navegador)**:

```mermaid
sequenceDiagram
    participant Mesero as Tablet / POS (HTTPS)
    participant API as Backend NestJS + PostgreSQL (RLS)
    participant SSE as Bus Tiempo Real (SSE)
    participant Agent as Agente Local Windows (apps/print-agent)
    participant Printer as Impresora Térmica (TCP 9100 / USB)

    Mesero->>API: POST /operaciones/ordenes/:id/enviar-cocina
    API->>API: Transacción Atómica: Avanza Ronda + Descuenta Inventario + Encola PrintJobs por Estación
    API->>SSE: Emite print.job_creado y cocina.ronda_enviada (post-commit)
    Agent->>API: GET /impresion/agente/trabajo-pendiente (Token SHA-256)
    API-->>Agent: Trabajos PENDIENTE del tenant
    Agent->>Agent: Persiste en cola local en disco + Renderiza bytes ESC/POS (@gastromanager/print)
    Agent->>Printer: Envía bytes CP858 por TCP 9100 o USB Spooler Windows
    Printer-->>Agent: Impresión física + Corte parcial (GS V 66 3)
    Agent->>API: POST /impresion/agente/jobs/:jobId/ack ({ estado: "OK" })
    API->>SSE: Emite print.job_actualizado
```

---

## 2. Modelo de Datos y Ruteo por Estación

### 2.1 Estaciones (`impresoras`)
Cada restaurante puede dar de alta múltiples impresoras térmicas (`ENABLE` + `FORCE ROW LEVEL SECURITY`):
- **`tipo`:** `cocina` | `barra` | `caja`
- **`conexion`:** `red` (TCP/IP puerto `9100`) | `usb` (Recurso compartido en Windows `\\localhost\NombreImpresora`) | `simulador`
- **`anchoMm`:** `80` (48 columnas en Fuente A) o `58` (32 columnas en Fuente A)
- **`esPredeterminada`:** Define la estación por defecto cuando una categoría de producto no tiene impresora explícita asignada.

### 2.2 Reglas de Ruteo (`ruteo-estaciones.ts`)
1. **Envío a Cocina (`COMANDA`):**
   - Al ejecutar `POST /operaciones/ordenes/:id/enviar-cocina`, los renglones pendientes de la ronda se agrupan por la impresora asignada a su `CategoriaProducto` (`categoria.impresoraId`).
   - Si una categoría no tiene impresora asignada (o su impresora está inactiva), se enruta a la impresora activa de tipo `cocina` o `barra` marcada como `esPredeterminada` (o la primera activa en orden de ID).
   - Se genera **un `PrintJob` independiente por cada estación destino** dentro de la misma transacción SQL que cambia el estado de los renglones a `en_preparacion`.
2. **Ticket de Cuenta (`TICKET`) y Corte de Caja (`CORTE`):**
   - Se enrutan a la impresora activa de tipo `caja` predeterminada (con fallback a cualquier impresora activa del restaurante si solo cuenta con una impresora).

### 2.3 Idempotencia de Trabajos (`print_jobs`)
La tabla `print_jobs` posee la restricción única compuesta:
```sql
UNIQUE (tenant_id, tipo, referencia, impresora_id)
```
- **Comanda original:** `referencia = "ORDEN:<ordenId>:RONDA:<ronda>"` (garantiza que un doble clic o reintento de red jamás imprima dos veces la misma ronda en cocina).
- **Ticket original:** `referencia = "TICKET:ORDEN:<ordenId>"`.
- **Corte Z original:** `referencia = "CORTE:TURNO:<turnoId>"`.
- **Reimpresión autorizada:** `referencia = "<base>:REIMP:<uuid>"`, `es_reimpresion = true`.

---

## 3. Paquete Puro `@gastromanager/print`
Ubicado en `packages/print/src/index.ts`, es un módulo TypeScript puro (sin I/O ni dependencias nativas) compartido entre el servidor, el agente y las pruebas:
- **Codificación CP858 (`ESC t 19`):** Mapea determinísticamente caracteres del español mexicano (`á, é, í, ó, ú, Á, É, Í, Ó, Ú, ñ, Ñ, ü, Ü, ¿, ¡, º, ª, $`) a sus bytes exactos en la página de códigos 858, evitando caracteres corruptos en tickets y comandas.
- **Plantillas incluidas:**
  1. `renderComandaCocina`: Encabezado invertido por estación, mesa, mesero, ronda, cantidad, modificadores (`+ ...`) y notas de preparación (`>> NOTA: ...`), sin precios.
  2. `renderTicketCuenta`: Datos fiscales del restaurante, folio (`ORD-...` o `PROV-...` con leyenda de folio provisional), desglose de platillos y modificadores, subtotal, descuentos, IVA 16%, propina, total en doble alto/ancho, métodos de pago, **espacio reservado para Código QR de Autofacturación CFDI 4.0** (Sprint 4) y pulso automático de apertura de cajón de dinero (`ESC p 0 25 250`) cuando hay cobro en efectivo y no es reimpresión.
  3. `renderCorteZ`: Resumen de cierre de turno (fondo inicial, ventas en efectivo, otros métodos, entradas/salidas de caja, efectivo esperado, conteo físico y diferencia).
  4. `renderPaginaPrueba`: Diagnóstico de ancho de papel (`58 mm` / `80 mm`), prueba de acentos/eñes CP858 y datos de conexión.
  5. `renderAperturaCajon`: Pulso eléctrico aislado para cajón RJ11.

---

## 4. Agente Local (`apps/print-agent`)
- **Emparejamiento Seguro (OTP):** El gerente genera un código de un solo uso (`GM-XXXXXX`, vigencia de 15 minutos) en **Configuración > Impresoras**. En la base de datos solo se guarda su hash `SHA-256`. Al canjearlo (`POST /impresion/agente/canjear`), el servidor emite una credencial de dispositivo (`gmpa_<64-hex>`) cuyo hash `SHA-256` se almacena en `print_agents.credential_hash` y se valida mediante la función `SECURITY DEFINER` `app_authenticate_print_agent`.
- **Cola Persistente y Dead-Letter:** Los trabajos descargados se guardan atómicamente en disco (`agent-queue.json`) antes de tocar la impresora. Si la PC de caja se apaga a mitad de un trabajo, al reiniciar retoma el envío. Tras 5 fallos con backoff exponencial, el trabajo pasa a `DEAD_LETTER` y se reporta `ERROR` a la nube.
- **Respaldo en Navegador (`window.print()`):** Si el restaurante no tiene un agente activo o falla la cola térmica, el Comandero abre automáticamente la vista previa imprimible del navegador con diseño térmico de 80 mm.

---

## 5. Auditoría de Reimpresiones
Toda llamada a `POST /impresion/jobs/reimprimir` exige el permiso `imprimir:reimprimir` (roles Admin, Gerente y Cajero), inyecta el encabezado `*** REIMPRESIÓN ***` en el documento térmico y registra un evento inmutable `REIMPRIMIR` en `audit_log` con el usuario autorizador, orden/turno y motivo.
