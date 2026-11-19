# Sprint 4 — Línea Base de Reconocimiento (`SPRINT4-BASELINE.md`)

- **Rama:** `feat/sprint-4-cfdi` (creada desde `feat/sprint-h-hardening` `e09acb8`, que integra Sprints 0–3 y H; `main` sigue en `2d181f2` por regla de no merge). Reportes existentes verificados: `SPRINT0-REPORT.md`, `SPRINT1-REPORT.md`, `SPRINT2-REPORT.md`, `SPRINT3-REPORT.md`, `docs/hardening/REPORTE.md`.
- **Datos del dueño faltantes:** `PAC elegido` y `Contacto del contador` están sin completar. Conforme a la regla del Sprint 4, se construye el puerto `FiscalProvider` + `FakeFiscalProvider` + pruebas de contrato omitibles sin credenciales, deteniéndose antes del adaptador HTTP de un PAC específico.

## Hallazgos del Código Existente (Solo Lectura)
1. **Motor de precios e IVA (`packages/shared-types/src/pricing.ts` y `apps/api/src/modules/operaciones/domain/pricing.ts`):**
   - Usa `ExactDecimal` (basado en `BigInt`, escala `10^8`, redondeo `ROUND_HALF_UP`).
   - Calcula `subtotal` e `impuestos` a **nivel de orden** (`subtotal = total / (1 + tasa)`, `impuestos = total - subtotal`). Para CFDI 4.0 (que exige base e impuesto por `Concepto` conforme al Anexo 20), requerirá algoritmo determinista de reparto de centavos (residuo mayor) para cuadrar al centavo con el ticket.
2. **Modelos de BD relevantes (`prisma/schema.prisma`):**
   - `Tenant`: ya incluye `configFiscal Json?` e `ivaTasa Decimal(5,4) @default(0.16)`.
   - `Producto`: ya incluye `ivaIncluido Boolean @default(true)` e `iepsTasa Decimal(5,4) @default(0)`; faltan `claveProdServ`, `claveUnidad` y `objetoImp`.
   - `Orden`, `DetalleOrden`, `Pago`, `Propina`: `Propina` vive en tabla separada (`propinas`) y no se suma a `Orden.total`. `Pago` soporta pagos mixtos (`efectivo`, `tarjeta_debito`, `tarjeta_credito`, `transferencia`).
   - `ClienteFacturacion`: ya existe en `clientes_facturacion` con RLS (`rfc`, `razonSocial`, `regimenFiscal`, `usoCfdi`, `codigoPostal`, `correo`).
3. **Ticket y espacio de QR (`apps/web/src/components/impresion/ticket.tsx` y `packages/print/src/index.ts`):**
   - Ambos ya exponen `qrFacturacionUrl?: string` y sección reservada `[ QR FACTURACIÓN / VERIFICACIÓN ]`; listos para recibir el enlace HMAC `/autofactura/{token}`.
4. **Patrón `SECURITY DEFINER` (`prisma/migrations/20261005160000_rls_isolate_tenants/migration.sql`):**
   - `app_find_tenant_by_slug` usa `SECURITY DEFINER SET search_path = public`, `REVOKE ALL FROM PUBLIC` y `GRANT EXECUTE TO app_user`. Se replicará este patrón para resolver el tenant desde tokens HMAC de autofactura pública.
5. **RBAC y Calidad (`packages/shared-types/src/permissions.ts`, `scripts/quality-gate.js`):**
   - Permisos centralizados en `PERMISSIONS` y `ROLES_DEFAULT`. Faltan `facturacion:ver`, `facturacion:emitir`, `facturacion:cancelar`, `facturacion:configurar`.
   - `audit_log.accion` es `VarChar(20)` y `quality-gate.js` exige Prettier, 0 errores ESLint y `>= 80%` líneas en módulos críticos.
