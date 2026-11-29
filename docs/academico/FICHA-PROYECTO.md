# Ficha Técnica del Proyecto — GastroManager MX

**Asignatura:** Bloque I — Introducción al desarrollo de proyectos con calidad (UNE, IL370)  
**Proyecto:** GastroManager MX (SaaS Multi-Tenant de Operación Restaurantera en México)  
**URL del Repositorio Funcional (GitHub):** https://github.com/JimmyARJ/gastromanager-mx  
**Rama principal de entrega:** `main` (con historial de ingeniería en `chore/sprint-5-produccion` / `feat/sprint-4-cfdi`)

---

## 1. Problema de Negocio que Resuelve

Los restaurantes pequeños y medianos en México (taquerías, cafeterías y restaurantes casuales) operan frecuentemente con hojas de cálculo o puntos de venta locales desconectados que presentan cinco problemas críticos:

1. **Fugas de efectivo y robo hormiga:** Descuentos o cancelaciones sin trazabilidad, cortes de caja manipulables y falta de separación de permisos por rol (mesero, cocinero, cajero, gerente, dueño).
2. **Interrupción del servicio en hora pico:** Caídas de internet del local que impiden tomar comandas, enviar órdenes a cocina o cobrar en efectivo, así como comandas perdidas o duplicadas en impresoras térmicas.
3. **Descontrol de costos e inventario:** Desconocimiento del costo real por platillo (_Food Cost %_), merma no auditada y errores de redondeo al calcular IVA (16%), propinas y cuentas divididas.
4. **Complejidad fiscal en México (CFDI 4.0):** Dificultad para ofrecer autofacturación rápida por QR al comensal, cuadrar centavos de IVA por concepto y conciliar la Factura Global del periodo para el contador sin duplicar ingresos.
5. **Riesgo legal y de privacidad:** Falta de aislamiento seguro en plataformas multi-restaurante y ausencia de registro formal de aceptación de términos y tratamiento de datos personales bajo la legislación mexicana (LFPDPPP).

---

## 2. Arquitectura y Componentes Principales (Monorepo)

| Componente                                        | Ruta en Repositorio                                                                   | Tecnología Principal                                    | Responsabilidad                                                                                                                                                                                                                           |
| :------------------------------------------------ | :------------------------------------------------------------------------------------ | :------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **API Backend Multi-Tenant**                      | `apps/api`                                                                            | NestJS 11, TypeScript estricto, Prisma 6, PostgreSQL 16 | Lógica de negocio, autenticación JWT en cookies `httpOnly`, RBAC con default-deny, RLS por transacción (`set_config`), inventario/recetas, cola de impresión, sincronización offline, facturación CFDI 4.0 y aceptación legal versionada. |
| **Aplicación Web / PWA (POS, KDS y Autofactura)** | `apps/web`                                                                            | Next.js 16, React 19, Tailwind CSS, IndexedDB           | Comandero touch-first, pantalla de cocina en tiempo real (KDS vía SSE), inventario/recetas, portal público móvil de autofactura por QR (`/autofactura/[token]`), gestión de CFDI y operación offline en efectivo con Outbox.              |
| **Agente Local de Impresión**                     | `apps/print-agent`                                                                    | Node.js / TypeScript (Servicio Windows)                 | Puente local en la PC de caja con cola persistente en disco e idempotencia que recibe trabajos desde la nube o LAN e imprime en impresoras térmicas de cocina/barra/caja por TCP 9100 o USB.                                              |
| **Motor ESC/POS Puro**                            | `packages/print`                                                                      | TypeScript puro sin I/O                                 | Generación binaria ESC/POS de comandas, tickets con código QR de autofactura, cortes Z y pruebas en 58 mm / 80 mm con codificación CP858 para español (`ñ`, acentos).                                                                     |
| **Tipos Compartidos y Motor Decimal**             | `packages/shared-types`                                                               | TypeScript puro sin I/O                                 | Catálogo de permisos RBAC, planes de suscripción y motor aritmético decimal exacto (`ExactDecimal` basado en `BigInt`) para eliminar errores de punto flotante en dinero e impuestos.                                                     |
| **Base de Datos y Migraciones**                   | `prisma/schema.prisma`, `prisma/migrations/`                                          | PostgreSQL 16                                           | 19 migraciones versionadas; 100% de las tablas con `tenant_id` protegidas con `ENABLE` + `FORCE ROW LEVEL SECURITY` bajo el rol `app_user` (`NOBYPASSRLS`) y registros inmutables (`audit_log`, `aceptaciones_legales`, `cfdis`).         |
| **Pipeline de Calidad y Evidencia**               | `.github/workflows/ci.yml`, `scripts/quality-gate.js`, `docs/hardening/evidencia.ps1` | GitHub Actions, ESLint, Prettier, Jest, PowerShell      | Análisis estático, Ratchet de complejidad y cobertura (`>= 80%` en 18 módulos críticos), escaneo de secretos (`0` expuestos), meta-test RLS y generación reproducible de evidencia.                                                       |
