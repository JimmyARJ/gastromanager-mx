# Facturación Electrónica CFDI 4.0 — GastroManager MX

> **Aviso importante:** Este documento describe la arquitectura técnica del módulo de facturación CFDI 4.0 de GastroManager MX basada en el Anexo 20 y guías de llenado del SAT. El software no sustituye asesoría fiscal; las decisiones fiscales abiertas están registradas en [FISCAL-PREGUNTAS.md](./FISCAL-PREGUNTAS.md) para validación del contador del restaurante.

## 1. Alcance y Exclusiones

### Incluido en Sprint 4
- **Configuración de emisor fiscal por restaurante (`emisores_fiscales`)**: RFC, razón social en mayúsculas sin régimen societario, régimen fiscal SAT (`c_RegimenFiscal`), código postal de expedición, series y folios fiscales independientes del folio interno de orden (`serie` / `serieGlobal`), periodicidad global, plazo de autofactura y claves SAT por defecto.
- **Custodia segura de CSD** (Certificado de Sello Digital): modo preferido `PAC_DELEGADO` y respaldo `AES_256_GCM_LOCAL` con AAD por `tenant_id` (ADR-0007).
- **Emisión de CFDI 4.0 individual**:
  - Desde el **comandero** (`/comandero`, botón *Facturar (CFDI 4.0)*) y desde `/facturacion`.
  - Desde **autofactura pública por QR** (`/autofactura/[token]`), cuyo enlace firmado se imprime en el ticket térmico.
- **Emisión de Factura Global por periodo** (`XAXX010101000`, `PUBLICO EN GENERAL`, `616`, `S01`) con conciliación exacta contra órdenes cobradas del periodo.
- **Cancelación de CFDI** (motivos SAT `01` a `04`), consulta de estatus ante el SAT y liberación controlada de órdenes cuando se cancela una factura global.
- **Descarga de XML y PDF** (autenticada y por enlace temporal firmado de 15 minutos en autofactura) y **exportación mensual ZIP para el contador** (`resumen-YYYY-MM.csv` + `xml/` + `pdf/` + `acuses/`).

### Fuera de alcance en esta fase
Complemento de pago (`REP`), notas de crédito (`TipoDeComprobante="E"`), nómina, carta porte, retenciones, contabilidad electrónica, múltiples RFC emisores por restaurante y envío automático por correo electrónico.

---

## 2. Arquitectura y Puerto `FiscalProvider`

El módulo vive en `apps/api/src/modules/facturacion/` y separa el dominio fiscal puro de la comunicación con el PAC mediante el puerto `FiscalProvider` (`providers/fiscal-provider.interface.ts`):

- **Dominio puro (sin efectos de red/BD, cobertura >= 88%):**
  - `domain/cfdi-builder.ts`: aritmética decimal exacta (`BigInt` / `Decimal`), distribución de IVA por concepto con método del **residuo mayor (Largest Remainder)** para cuadrar al centavo con el ticket, selección de `FormaPago` en pagos mixtos y construcción de payload individual y global.
  - `domain/csd-vault.ts`: validación de RFC/CP, cifrado autenticado `AES-256-GCM` con `tenant_id` como AAD y sanitización de respuestas (`EmisorSafeView`).
  - `domain/autofactura-token.ts`: tokens HMAC-SHA256 con `crypto.timingSafeEqual`, enlaces temporales firmados de descarga (TTL 15 min), validación de plazo (`FIN_MES` / `DIAS_NATURALES`) y limitador de tasa por ventana deslizante.
  - `domain/zip-builder.ts`: generador PKZIP STORE + CRC32 sin dependencias externas para el paquete mensual del contador.
- **Proveedor activo (`FakeFiscalProvider`):** Al no haberse seleccionado aún el PAC definitivo del dueño, el módulo inyecta `FakeFiscalProvider` (cumple el contrato completo `FiscalProvider`, valida reglas SAT básicas, soporta simulación de timeouts inciertos y genera XML CFDI 4.0 + PDF mínimo válido). Cuando se elija el PAC, solo se implementa el adaptador HTTP concreto y se conecta en `FacturacionModule` sin modificar lógica de negocio.

---

## 3. Modelo de Datos, RLS e Inmutabilidad

Migraciones aplicadas:
- `20261119100000_cfdi_emisor_catalogos_productos_rbac`
- `20261119110000_cfdi_comprobantes_cola_autofactura`

### Tablas con `tenant_id` (todas con `ENABLE` + `FORCE ROW LEVEL SECURITY`)
| Tabla | Propósito | Reglas de integridad |
| :--- | :--- | :--- |
| `emisores_fiscales` | Datos fiscales y referencia/bóveda CSD del restaurante | `UNIQUE (tenant_id)`; nunca expone claves ni contraseñas en API |
| `cfdis` | Comprobantes individuales y globales (payload, XML, SHA-256, PDF, acuse) | `REVOKE DELETE FROM app_user`; índice único parcial `cfdis_tenant_orden_activo_uniq` impide dos CFDI individuales activos sobre la misma orden |
| `cfdi_ordenes` | Relación entre factura global y órdenes incluidas | `REVOKE DELETE FROM app_user`; índice único parcial `cfdi_ordenes_tenant_orden_activa_uniq` impide incluir la misma orden en dos globales activas |
| `cfdi_jobs` | Cola duradera de timbrado/reintentos | Concurrencia segura mediante `SELECT ... FOR UPDATE SKIP LOCKED` |

### Excepciones sin `tenant_id` (justificación explícita)
1. **Tabla `sat_catalogos`:** Almacena catálogos públicos y oficiales del SAT (Anexo 20 CFDI 4.0, versión cargada `SAT-CFDI40-2025.1`: `c_RegimenFiscal`, `c_UsoCFDI`, `c_FormaPago`, `c_ClaveUnidad`, `c_ObjetoImp`, `c_Periodicidad`, `c_Meses`, `c_MotivoCancelacion`, `c_ClaveProdServ`). Es información normativa pública compartida de solo lectura para todos los tenants; no contiene datos de clientes ni transacciones.
2. **Función `app_resolve_ticket_for_autofactura(uuid, bigint)` (`SECURITY DEFINER`):** El portal público de autofactura por QR no tiene sesión autenticada ni `app.current_tenant_id` al recibir la petición HTTP. Antes de invocar esta función, la API verifica la firma HMAC-SHA256 del token con `timingSafeEqual`. La función tiene `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO app_user`, `SET search_path = public, pg_temp`, y únicamente devuelve `(tenant_id, tenant_activo, orden_id, estatus)` para que el servicio abra a continuación una transacción aislada con `prisma.runAsTenant(tenantId, ...)`. Ante cualquier token inválido, manipulado o inexistente, el endpoint devuelve un `404 TICKET_NO_DISPONIBLE` uniforme para prevenir enumeración entre tenants.

---

## 4. Reglas Fiscales Implementadas y Alineación con el Código

- **Estatus de orden cobrada:** En `operaciones.service.ts`, una orden completamente pagada y cerrada adquiere `estatus = 'cerrada'` (garantizado por `cerrarOrden` tras verificar `totalPagado >= totalOrden`). Los servicios de facturación (`cfdi.service.ts`, `autofactura.service.ts`, `factura-global.service.ts`) aceptan `estatus IN ('cerrada', 'pagada')` y excluyen órdenes abiertas, canceladas o en revisión.
- **Propina fuera del CFDI:** Por defecto (ADR-0006, pregunta `F-01`), la propina no forma parte del subtotal, base de IVA ni total del comprobante.
- **Cuadre al centavo (Residuo Mayor):** Cada renglón calcula su base e IVA con aritmética exacta; cualquier diferencia de redondeo de centavos frente al total del ticket se ajusta sobre los conceptos con mayor residuo fraccional, garantizando que `SubTotal - Descuento + TotalImpuestosTrasladados === TotalTicket` en tasas 16% y 8% y con descuentos a nivel orden.
- **Pagos mixtos:** Se selecciona la clave `c_FormaPago` del método con mayor monto cobrado; en empate exacto se prioriza el medio electrónico (`04` > `28` > `03` > `08` > `01`, sujeto a validación `F-02`).
- **Prevención de doble timbrado:** Cada CFDI nace en `PENDIENTE` con `referenciaIdempotencia` única y un registro en `cfdi_jobs`. Si ocurre un timeout incierto con el PAC, antes de reintentar `timbrar()` el worker consulta `consultarPorReferencia(referenciaIdempotencia)`; si el PAC ya timbró el comprobante, se recupera el UUID y XML existente en lugar de generar un segundo CFDI.
- **Cancelación sin alterar caja:** Cancelar un CFDI jamás modifica el estatus de `Orden` ni de `Pago` en caja. Si se cancela una factura `GLOBAL`, los enlaces en `cfdi_ordenes` pasan a `activa = false`, liberando esas órdenes para refacturación individual o nueva global.
- **Redacción de secretos:** `log-redactor.ts` redacta `csdPassword`, `keyBase64`, `cerBase64`, `csdCerCifrado`, `csdKeyCifrado`, `csdPasswordCifrado` y bloques PEM (`-----BEGIN ... PRIVATE KEY-----`) antes de emitir cualquier log.

---

## 5. Exportación Mensual para el Contador

Endpoint: `GET /api/v1/facturacion/exportacion/mensual?anio=YYYY&mes=MM` (permiso `facturacion:ver`, auditado con acción `EXPORTAR_CFDI_ZIP`).

Contenido del archivo `CFDI-YYYY-MM.zip`:
- `resumen-YYYY-MM.csv`: listado tabular con serie, folio fiscal, tipo, estado, UUID, fecha de timbrado, RFC y nombre del receptor, forma de pago, subtotal, descuento, impuestos, total, `xml_sha256` y motivo de cancelación. Las celdas que inician con `=`, `+`, `-`, `@`, `\t` o `\r` se neutralizan con prefijo `'` para prevenir inyección de fórmulas en Excel/Sheets.
- `xml/<serie>-<folio>-<uuid>.xml`: XML timbrado de cada comprobante del mes.
- `pdf/<serie>-<folio>-<uuid>.pdf`: representación impresa en PDF.
- `acuses/<serie>-<folio>-<uuid>-acuse-cancelacion.xml`: acuse XML de cancelación cuando exista.

---

## 6. Permisos RBAC y Auditoría

| Acción / Endpoint | Permiso requerido | Roles por defecto | Acción en `audit_log` |
| :--- | :--- | :--- | :--- |
| Consultar emisor, CFDIs, conciliación, XML/PDF, estatus SAT, ZIP mensual | `facturacion:ver` | `admin`, `gerente`, `cajero`, `mesero` | `EXPORTAR_CFDI_ZIP` (en ZIP) |
| Emitir CFDI individual, factura global, reintentar timbrado, guardar cliente frecuente | `facturacion:emitir` | `admin`, `gerente`, `cajero`, `mesero` | `TIMBRAR_CFDI`, `ERROR_TIMBRADO_CFDI`, `EMITIR_CFDI_GLOBAL` |
| Cancelar CFDI | `facturacion:cancelar` | `admin`, `gerente` | `CANCELAR_CFDI` |
| Configurar emisor, cargar CSD, actualizar claves fiscales de productos | `facturacion:configurar` | `admin` | `CONFIG_FISCAL`, `CARGAR_CSD`, `PROD_FISCAL_MASIVO` |
| Catálogos SAT y autofactura pública por QR | `@Public()` (justificado) | Público (con HMAC + rate limit) | `TIMBRAR_CFDI` (`actorId: null`) |
