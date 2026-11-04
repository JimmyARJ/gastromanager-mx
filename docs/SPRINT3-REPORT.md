# Reporte de Cierre — Sprint 3: Impresión Térmica y Modo Offline

**Fecha:** 2026-11-04  
**Rama:** `feat/sprint-3-impresion-offline`  
**Estado:** Completado y Verificado (Tests Unitarios, Snapshot, Resiliencia, RLS y E2E en verde)

---

## 1. Resumen Ejecutivo de Entregables

| Paso | Entregable | Commit |
|---|---|---|
| **Paso 0** | Reconocimiento de línea base (`docs/SPRINT3-BASELINE.md`) y verificación de reportes previos (`SPRINT0`, `SPRINT1`, `SPRINT2`). | `2255b73` |
| **Paso 1** | Spike de impresión térmica ESC/POS (`scripts/spike-escpos.js`) y decisión arquitectónica documentada en `docs/adr/0004-arquitectura-impresion.md` (Arquitectura A: Agente Local en PC de Caja Windows + Cola en Nube + Respaldo en Navegador). | `180742f` |
| **Paso 2** | Modelo `Impresora` extendido, ruteo por categoría de producto → estación (`cocina`, `barra`, `caja`), cola `PrintJob` con RLS e idempotencia compuesta `(tenant_id, tipo, referencia, impresora_id)`, permisos `impresoras:ver`, `impresoras:configurar`, `imprimir:reimprimir` y creación transaccional al enviar a cocina. | `8aeec04` |
| **Paso 3** | Paquete compartido puro `@gastromanager/print` (`packages/print`) sin I/O: codificación CP858 para español mexicano (`Piña colada`, `Jalapeño`, `Cuenta N.º 1`), ajuste a 58 mm (32 cols) y 80 mm (48 cols), plantillas de comanda, ticket con espacio QR CFDI 4.0, corte Z, página de prueba y apertura de cajón (`ESC p`), con 10 pruebas unitarias y 6 snapshots inline. | `9656eae` |
| **Paso 4** | Agente Local de Impresión (`apps/print-agent`) con emparejamiento de un solo uso (`GM-XXXXXX` → hash SHA-256), credencial de dispositivo (`gmpa_...`) autenticada con función `SECURITY DEFINER`, cola persistente atómica en disco con reintentos, backoff y dead-letter, envío TCP 9100 y USB Windows, endpoint LAN autenticado e instaladores de servicio de Windows (`sc.exe`). | `9917de6` |
| **Paso 5** | Interfaz web de configuración y operación (`apps/web`): pestaña **Config > Impresoras** (alta/edición, ruteo por categoría, asistente de emparejamiento OTP, estado en vivo vía SSE, botón de prueba) y operación en **Comandero** (impresión de ticket, reimpresión auditada con motivo y marca `*** REIMPRESIÓN ***`, respaldo a `window.print()`). | `9b5d0c3` |
| **Paso 6** | Modo Offline (`docs/adr/0005-alcance-y-sincronizacion-offline.md`): PWA (`manifest.json` + `sw.js`), IndexedDB (`gastromanager_offline_v1`) con borrado al cerrar sesión y TTL duro de 12 h por turno, motor puro de precios compartido (`ExactDecimal` en `@gastromanager/shared-types`), bitácora `producto_precio_historial`, sincronización secuencial idempotente (`POST /operaciones/offline/sync`), resolución de conflictos y Bandeja de Problemas del Gerente (`REQUIERE_REVISION`). | `3decb95`, `96b3382` |

---

## 2. Decisiones de Arquitectura (ADRs)

1. **[ADR 0004 — Arquitectura de Impresión Térmica ESC/POS](./adr/0004-arquitectura-impresion.md):**
   - Se eligió la **Opción A (Agente Local en PC de Caja Windows)** tras comprobar en el spike que el navegador en HTTPS bloquea sockets TCP 9100 directos y peticiones HTTP a IPs privadas de la LAN por *Mixed Content* y *Private Network Access (PNA)*.
2. **[ADR 0005 — Alcance, Seguridad y Sincronización del Modo Offline](./adr/0005-alcance-y-sincronizacion-offline.md):**
   - Define las fronteras operativas offline (solo efectivo, sin cancelaciones/descuentos con PIN ni corte Z offline), el motor compartido `ExactDecimal`, la caducidad de sesión de 12 h y la política de **nunca modificar en silencio un monto ya cobrado** (derivando discrepancias a `REQUIERE_REVISION`).

---

## 3. Versiones de Librerías y Entorno Verificadas

- **Node.js / TypeScript:** `typescript@^5.0.0`, `@types/node@^22.0.0`
- **Backend (`apps/api`):** `@nestjs/common@^10.0.0`, `@prisma/client@^6.0.0`, `decimal.js@^10.6.0`, `class-validator@^0.14.1`
- **Frontend (`apps/web`):** `next@14.2.35`, `react@^18`, `lucide-react@^1.16.0`, `sonner@^2.0.7`
- **Testing:** `jest@^29.7.0`, `supertest@^7.0.0`, `@playwright/test@^1.59.1`

### Nota sobre diferencias entre el prompt y el código existente (Regla 1)
- En `prisma/schema.prisma`, el modelo `AuditLog` define `accion @db.VarChar(20)`. Por ello, las acciones de auditoría del Sprint 3 se nombraron dentro del límite de 20 caracteres: `REIMPRIMIR`, `EMPAREJAR_AGENTE`, `REVOCAR_AGENTE` y `RESOLVER_OFFLINE`.
- El DTO `RegisterDto` de `/auth/register` no incluye `pinAcceso` (se asigna en personal); las pruebas E2E respetan ese contrato.

---

## 4. Limitaciones Comerciales que el Dueño Debe Saber para Vender

1. **PC de Caja Encendida para Impresión Térmica Directa:** Para imprimir en impresoras térmicas de red (TCP 9100) o USB sin cuadros de diálogo del navegador, el restaurante debe mantener encendida su PC de Caja con el servicio `GastroManagerPrintAgent`. Si no cuenta con PC de Caja, puede imprimir desde el navegador (`window.print()`).
2. **Impresión desde Tablets cuando se Cae el Internet:** Si se cae el internet del restaurante, las tablets en HTTPS siguen tomando órdenes y cobrando en efectivo en Modo Offline, pero las comandas encoladas en la nube se imprimirán automáticamente al regresar el internet (o desde la propia PC de Caja en `http://localhost`).
3. **Pantalla de Cocina (KDS) Requiere Conexión:** En este sprint no se instala un servidor de base de datos local en el restaurante; por lo tanto, el KDS requiere conexión con el servidor en la nube para recibir eventos SSE. Durante un corte de internet se recomienda operar con comandas impresas desde caja.
4. **Pagos Offline Exclusivamente en Efectivo:** Durante un corte de internet, los cobros con tarjeta bancaria o transferencia están deshabilitados en el Comandero porque requieren confirmación en línea.

---

## 5. Deuda Técnica y Riesgos Residuales

1. **Código QR de Autofacturación CFDI 4.0 (Reservado para Sprint 4):** Tanto el renderer ESC/POS (`packages/print`) como la vista web (`ticket.tsx`) ya incluyen el recuadro y URL reservada (`qrFacturacionUrl`); en el Sprint 4 se conectará con el PAC de timbrado fiscal.
2. **Descuento de Inventario en Órdenes Sincronizadas Directamente como Cerradas:** Cuando una orden se crea y cobra íntegramente offline y luego se sincroniza, registra los renglones, pagos y folios (`PROV-...` → `ORD-...`); si una orden offline pasó por `ENVIAR_COCINA`, ejecuta el descuento de inventario por receta dentro de la misma secuencia.
3. **Certificado TLS Local para Impresión LAN Directa desde Tablets iOS/Android:** Si en el futuro se desea que una tablet en `https://app.gastromanager.mx` imprima directo contra la IP LAN de la PC de Caja sin pasar por la nube durante un apagón de internet, será necesario aprovisionar un subdominio DNS con certificado TLS válido (`*.local.gastromanager.mx`) para cumplir con las políticas de contenido mixto de Safari y Chrome.
