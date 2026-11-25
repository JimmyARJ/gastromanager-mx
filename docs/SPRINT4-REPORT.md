# Reporte Final — Sprint 4: Facturación Electrónica CFDI 4.0

**Fecha de cierre:** 2026-11-25
**Rama:** `feat/sprint-4-cfdi` (sin merge a `main`, conforme a reglas de trabajo)

> **Aviso importante:** Este módulo implementa las reglas técnicas de CFDI 4.0 conforme al Anexo 20 y guías de llenado del SAT, pero no constituye asesoría fiscal. Las decisiones abiertas para confirmación del contador público del restaurante están documentadas en [FISCAL-PREGUNTAS.md](./FISCAL-PREGUNTAS.md) (`F-01` a `F-11`).

---

## 1. Datos del Dueño Pendientes y Alcance Construido

En el prompt de arranque quedaron sin completar:
- **PAC elegido:** `[COMPLETAR]`
- **Contador que validará las decisiones fiscales:** `[COMPLETAR]`

Conforme a la instrucción explícita (*"si faltan, construye solo el puerto y el proveedor falso y detente antes del adaptador real"*):
1. Se diseñó el puerto completo `FiscalProvider` (`apps/api/src/modules/facturacion/providers/fiscal-provider.interface.ts`) cubriendo custodia delegada de CSD, timbrado CFDI 4.0, consulta idempotente por referencia, cancelación SAT (`01`–`04`) y consulta de estatus ante el SAT.
2. Se implementó `FakeFiscalProvider` cumpliendo íntegramente el contrato, incluyendo validaciones de RFC/CP/régimen, simulación de timeouts inciertos y generación de XML CFDI 4.0 + PDF mínimo válido.
3. Se dejó lista la suite de contrato `fiscal-provider.contract.spec.ts`, que ejecuta todas las aserciones contra `FakeFiscalProvider` y salta limpiamente (`describe.skip`) el bloque de sandbox real hasta que se elija el PAC y se configuren `PAC_PROVIDER`, `PAC_SANDBOX_API_KEY` y `PAC_SANDBOX_BASE_URL` en `.env`.

---

## 2. Entregables Completados por Paso

- **Paso 0 — Reconocimiento:** Línea base documentada en [SPRINT4-BASELINE.md](./SPRINT4-BASELINE.md).
- **Paso 1 — ADRs fiscales y preguntas al contador:**
  - [ADR-0006](./adr/0006-decisiones-fiscales-cfdi-40.md): propina fuera del CFDI por defecto, cuadre al centavo por método del residuo mayor (*Largest Remainder*), pagos mixtos por mayor monto, series/folios fiscales separados del folio de orden, IEPS y `ObjetoImp`.
  - [ADR-0007](./adr/0007-custodia-csd-y-cola-timbrado.md): custodia delegada en PAC preferida + bóveda local `AES-256-GCM` con AAD por `tenant_id`, y cola PostgreSQL `FOR UPDATE SKIP LOCKED` con prevención de doble timbrado.
  - [FISCAL-PREGUNTAS.md](./FISCAL-PREGUNTAS.md): 11 preguntas abiertas (`F-01` a `F-11`) para revisión del contador.
- **Paso 2 — Emisor fiscal, catálogos SAT, custodia CSD y RBAC:**
  - Migración `20261119100000_cfdi_emisor_catalogos_productos_rbac`: tabla pública `sat_catalogos` (`SAT-CFDI40-2025.1`), tabla `emisores_fiscales` con `ENABLE` + `FORCE RLS`, columnas fiscales en `productos` (`clave_prod_serv`, `clave_unidad`, `objeto_imp`) y permisos `facturacion:ver`, `facturacion:emitir`, `facturacion:cancelar`, `facturacion:configurar` (este último exclusivo de `admin`).
  - Redacción automática de secretos CSD y bloques PEM en `log-redactor.ts` y sanitización en `csd-vault.ts`.
- **Paso 3 — Constructor puro CFDI 4.0, modelo `cfdis` y cola idempotente:**
  - Migración `20261119110000_cfdi_comprobantes_cola_autofactura`: tablas `cfdis`, `cfdi_ordenes` y `cfdi_jobs` con `ENABLE` + `FORCE RLS`, `REVOKE DELETE FROM app_user` en comprobantes, índices únicos parciales contra doble facturación activa y función `SECURITY DEFINER` `app_resolve_ticket_for_autofactura`.
  - `cfdi-builder.ts` con aritmética exacta (`BigInt`) y protocolo anti-doble-timbrado en `cfdi.service.ts` (`consultarPorReferencia` antes de reintentar tras timeout incierto).
- **Paso 4 — Autofactura pública por QR:**
  - Tokens HMAC-SHA256 verificados con `timingSafeEqual`, enlaces temporales firmados de 15 min para descarga XML/PDF, respuesta uniforme `404 TICKET_NO_DISPONIBLE` anti-enumeración, rate limit por IP y por token, validación de plazo (`FIN_MES` / `DIAS_NATURALES`), QR firmado embebido en tickets térmicos (`impresion.service.ts`) y portal móvil público `/autofactura/[token]`.
- **Paso 5 — Factura global por periodo:**
  - `factura-global.service.ts`: conciliación del periodo (`cuadreExacto`), exclusión de órdenes ya facturadas individualmente o canceladas, timbrado a `XAXX010101000` (`PUBLICO EN GENERAL`, `616`, `S01`) y bloqueo en `cfdi_ordenes`.
- **Paso 6 — Cancelación de CFDI:**
  - `cfdi-cancelacion.service.ts`: motivos SAT `01`–`04`, UUID sustituto obligatorio en `01`, `04` restringido a `GLOBAL`, manejo de `PENDIENTE_CANCELACION` cuando requiere aceptación del receptor (`> $1,000` nominativo), consulta de estatus SAT y liberación de `cfdi_ordenes` sin cancelar jamás `Orden` ni `Pago`.
- **Paso 7 — Interfaz web fiscal:**
  - Vista `/facturacion` (asistente fiscal, carga de CSD, listado de CFDIs con descarga XML/PDF/reintento/cancelación/estatus SAT, factura global y exportación mensual) y botón *Facturar (CFDI 4.0)* con modal en `/comandero`.
- **Paso 8 — Exportación mensual ZIP, contratos, E2E y documentación de producción:**
  - Generador ZIP sin dependencias externas (`zip-builder.ts` PKZIP STORE + CRC32) y `CfdiExportService` con protección contra inyección CSV (`resumen-YYYY-MM.csv` + `xml/` + `pdf/` + `acuses/`).
  - Documentación técnica en [CFDI.md](./CFDI.md) y lista de verificación operativa en [PASO-A-PRODUCCION-FISCAL.md](./PASO-A-PRODUCCION-FISCAL.md).

---

## 3. Diferencias Detectadas entre el Código Real y el Prompt (Regla 1)

1. **Estatus de orden cobrada (`cerrada` vs `pagada`):** En `apps/api/src/modules/operaciones/operaciones.service.ts` (`cerrarOrden`), al liquidar `totalPagado >= totalOrden` la orden pasa a `estatus = 'cerrada'` (no se utiliza `'pagada'` en el flujo operativo). Los servicios fiscales (`cfdi.service.ts`, `autofactura.service.ts`, `factura-global.service.ts`) se alinearon para aceptar `estatus IN ('cerrada', 'pagada')`, garantizando compatibilidad con el flujo real de salón/caja.
2. **Longitud de `audit_log.accion` (`VarChar(20)`):** El esquema existente restringe `accion` a 20 caracteres; todos los códigos de auditoría fiscal se diseñaron dentro de ese límite (`CONFIG_FISCAL`, `CARGAR_CSD`, `PROD_FISCAL_MASIVO`, `TIMBRAR_CFDI`, `ERROR_TIMBRADO_CFDI`, `EMITIR_CFDI_GLOBAL`, `CANCELAR_CFDI`, `EXPORTAR_CFDI_ZIP`).
3. **Subclase `PrismaService` en Prisma 6:** En Prisma `6.19.3`, acceder vía `this.prisma.platform.<delegate>` devuelve `undefined` para delegados recién añadidos; todos los servicios del módulo acceden directamente a `this.prisma.<delegate>` o dentro de `runAsTenant`/`withTenant` (`tx.<delegate>`).

---

## 4. Versiones Verificadas en el Entorno y Catálogos

| Componente / Catálogo | Versión verificada |
| :--- | :--- |
| Node.js / pnpm | `v24.19.0` / `12.3.4` |
| NestJS (`@nestjs/common`, `@nestjs/core`) | `^11.0.0` |
| Prisma / `@prisma/client` | `6.19.3` |
| Next.js | `16.3.4` |
| `decimal.js` | `10.6.0` |
| Jest / Supertest | `30.5.2` / `7.3.1` |
| Catálogos SAT semilla (`sat_catalogos`) | `SAT-CFDI40-2025.1` (Anexo 20 CFDI 4.0) |
| Dependencias nuevas añadidas | **0** (ZIP PKZIP/CRC32, HMAC y AES-256-GCM implementados con primitivas nativas de Node `crypto` / `Buffer`) |

---

## 5. Evidencia de Verificación Integral

- **UTF-8 sin BOM (`node scripts/check-bom.js`):** PASS (0 archivos con BOM).
- **Escaneo de secretos (`node scripts/scan-secrets.js`):** PASS (`306 archivos verificados, 0 secretos expuestos`).
- **Migraciones (`prisma migrate deploy`):** 19 migraciones aplicadas sin pendientes en `gastromanager_dev` y `gastromanager_test`.
- **Lint y Typecheck (`pnpm lint`):** 5/5 paquetes en verde (`0 errors`).
- **Pruebas unitarias y de contrato:**
  - `@gastromanager/print`: 1 suite, 10/10 pruebas y 6/6 snapshots en verde.
  - `@gastromanager/print-agent`: 1 suite, 4/4 pruebas en verde.
  - `@gastromanager/api`: 21/21 suites en verde (`86 passed`, `1 skipped` correspondiente al bloque de sandbox real sin credenciales PAC). Cobertura global de líneas: **69.28%**; `modules/facturacion/domain`: **95.97%** (`zip-builder.ts` 100%, `cfdi-builder.ts` 97.34%, `autofactura-token.ts` 93.22%, `csd-vault.ts` 88.88%); `modules/facturacion/providers`: **91.89%**.
- **Quality Gate (`pnpm quality:gate`):** PASS (Prettier 0 desformateados, techos ratchet de complejidad/líneas cumplidos y 18/18 módulos críticos `>= 80%` de cobertura).
- **Pruebas E2E reales (`gastromanager_test` con `app_user` y RLS forzado):** **6/6 suites, 35/35 pruebas en verde**, incluyendo `rls.e2e-spec.ts` y `sprint4-cfdi.e2e-spec.ts` (emisor, CSD sin fuga, autofactura QR idempotente, descarga firmada XML/PDF, anti-enumeración, fuera de plazo, factura global conciliada, cancelación motivo `04` sin afectar orden/pago, aislamiento RLS, bloqueo de `DELETE` en `cfdis`, exportación ZIP mensual y rate limit `429`).
- **Build de producción (`pnpm build`):** 5/5 paquetes compilados con éxito (incluyendo rutas `/facturacion` y `/autofactura/[token]`).

---

## 6. Deuda Técnica y Riesgos Residuales

1. **Adaptador HTTP del PAC real pendiente de elección del dueño:** Hasta seleccionar el PAC y ejecutar `fiscal-provider.contract.spec.ts` contra su sandbox oficial, el sistema no timbra ante el SAT real.
2. **Worker en segundo plano para `cfdi_jobs`:** La cola duradera en PostgreSQL (`FOR UPDATE SKIP LOCKED`) y el endpoint manual `POST /facturacion/cfdis/:id/reintentar` están listos, pero en despliegues multi-instancia conviene activar un cron/worker periódico dedicado que drene `cfdi_jobs` vencidos sin intervención manual.
3. **Almacenamiento de XML/PDF en base de datos:** Para volúmenes altos de facturación a varios años (5–10 años), se recomienda migrar `xmlContent` y `pdfBase64` a almacenamiento de objetos privado (ej. Cloud Storage con CMEK) conservando `xmlSha256` y la ruta en PostgreSQL.
4. **Limitador de tasa de autofactura en memoria:** `SlidingWindowRateLimiter` protege una instancia de API; al escalar horizontalmente debe respaldarse en Redis o Cloud Armor.
