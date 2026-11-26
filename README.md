# GastroManager MX

Plataforma SaaS B2B Multi-Tenant para la operación integral de restaurantes en México:

- **Comandero Táctil (POS) y Pantalla de Cocina (KDS)** en tiempo real vía SSE.
- **Turnos y Corte de Caja Ciego (Corte X / Z)** con autorización por PIN de supervisor y bitácora inmutable.
- **Modo Offline de Emergencia** (`IndexedDB Outbox`) para seguir tomando órdenes y cobrando en efectivo sin internet, más **Impresión Térmica ESC/POS** (58 mm / 80 mm) con agente local en Windows.
- **Inventario con Costo Promedio Ponderado (CPP)**, recetas con merma esperada, explosión automática de insumos y reportes de _Food Cost_.
- **Facturación Electrónica CFDI 4.0**: autofactura pública por QR en el ticket, facturación desde comandero, factura global por periodo, cancelación SAT y exportación mensual ZIP para el contador.
- **Monetización SaaS con Stripe**, aislamiento estricto **PostgreSQL Row-Level Security (`ENABLE + FORCE RLS`)** y marco de calidad/hardening (**ISO/IEC 25010, IEEE 730, ISO/IEC 33000**, controles preparados frente a SOC 2 / ISO 27001 y borradores legales LFPDPPP).

---

## Requisitos

- **Node.js** 20+
- **pnpm** 9+ (`corepack enable`)
- **PostgreSQL** 16 (local o vía `docker-compose up -d` en puerto `5433`)

## Inicio Rápido (Desarrollo / Evaluación Funcional)

1. **Configura variables de entorno** a partir de la plantilla:
   ```powershell
   Copy-Item .env.example .env
   ```
2. **Aplica migraciones, configura el rol `app_user` (RLS) y carga datos de demostración:**
   ```powershell
   npx prisma migrate deploy --schema=prisma/schema.prisma
   npx prisma generate --schema=prisma/schema.prisma
   npx tsx scripts/db-setup-app-role.ts
   npx prisma db seed
   ```
3. **Instala dependencias y arranca el monorepo** (`apps/api` en `:3001` y `apps/web` en `:3000`):
   ```powershell
   pnpm install
   pnpm run dev
   ```
4. **Ingresa con el restaurante demo** en `http://localhost:3000`:
   - **Slug del restaurante:** `tacos-el-patron`
   - **Dueño / Admin:** `admin` / `admin123` (PIN `0000`)
   - **Gerente:** `maria.g` / `gerente123` (PIN `5678`)
   - **Cajero:** `laura.c` / `cajero123` (PIN `4321`)
   - **Mesero:** `pedro.m` / `mesero123` (PIN `1234`)
   - **Cocina (KDS):** `juan.c` / `cocina123` (PIN `9999`)

---

## Verificación de Calidad, Seguridad y Pruebas

- **Typecheck y Linter (5 paquetes):** `pnpm lint`
- **Compuerta de Calidad (Prettier + Complejidad + Cobertura Crítica >= 80%):** `pnpm quality:gate`
- **Escaneo de Secretos y UTF-8 sin BOM:** `node scripts/check-bom.js ; node scripts/scan-secrets.js`
- **Pruebas Unitarias y Cobertura:** `pnpm --filter @gastromanager/api test -- --coverage`
- **Pruebas E2E (PostgreSQL real + RLS):** `pnpm --filter @gastromanager/api test:e2e -- --runInBand`
- **Generar PDF Académico Consolidado (UNE IL370):**
  ```powershell
  node scripts/generar-entregable-il370.js --equipo="Equipo" --repo="https://github.com/TU_USUARIO/gastromanager-mx"
  ```

---

## Documentación Principal (`/docs`)

- **Manuales de Uso y Operación:**
  - [`docs/GUIA-DE-USUARIO.md`](docs/GUIA-DE-USUARIO.md) — **Guía de Usuario paso a paso** (roles, caja, comandero, KDS, offline, inventario y CFDI 4.0)
  - [`docs/INSTALACION-IMPRESORAS.md`](docs/INSTALACION-IMPRESORAS.md) — Instalación del agente de impresión térmica ESC/POS
  - [`docs/PASO-A-PRODUCCION-FISCAL.md`](docs/PASO-A-PRODUCCION-FISCAL.md) — Lista de verificación fiscal antes de timbrar en producción
- **Arquitectura y Módulos Técnicos:**
  - [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Arquitectura multi-tenant y aislamiento RLS
  - [`docs/SECURITY.md`](docs/SECURITY.md) y [`docs/RBAC.md`](docs/RBAC.md) — Seguridad y matriz rol × endpoint
  - [`docs/BILLING.md`](docs/BILLING.md), [`docs/INVENTARIO.md`](docs/INVENTARIO.md), [`docs/IMPRESION.md`](docs/IMPRESION.md), [`docs/OFFLINE.md`](docs/OFFLINE.md), [`docs/CFDI.md`](docs/CFDI.md)
- **Entregables Académicos UNE — IL370 (`docs/academico/` y `docs/hardening/`):**
  - [`docs/academico/FICHA-PROYECTO.md`](docs/academico/FICHA-PROYECTO.md) — Ficha técnica y URL del repositorio
  - [`docs/academico/ISO25010-PRIORITARIAS.md`](docs/academico/ISO25010-PRIORITARIAS.md) y [`docs/hardening/ISO25010.md`](docs/hardening/ISO25010.md) — Evaluación ISO/IEC 25010
  - [`docs/academico/PLAN-SQA-RESUMEN.md`](docs/academico/PLAN-SQA-RESUMEN.md) y [`docs/hardening/PLAN-SQA.md`](docs/hardening/PLAN-SQA.md) — Plan SQA IEEE 730 e ISO/IEC 33000
  - [`docs/academico/REPORTE-ANALISIS-ESTATICO.md`](docs/academico/REPORTE-ANALISIS-ESTATICO.md) — Métricas estáticas, complejidad y cobertura
  - [`docs/academico/RUBRICA-CALIDAD.md`](docs/academico/RUBRICA-CALIDAD.md) — Rúbrica observable (4 criterios × 3 niveles)
