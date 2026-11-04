# Alcance del Sistema de Gestión y Clasificación de Activos — GastroManager MX

> **Aviso importante:** Este documento define el alcance técnico y organizacional de preparación para auditoría de **GastroManager MX**. El sistema **no cuenta con certificación ISO/IEC 27001 ni dictamen SOC 2**; los controles aquí referenciados corresponden a implementaciones técnicas con evidencia verificable pendientes de auditoría externa.

---

## 1. Alcance del Sistema (En Alcance vs. Fuera de Alcance)

### 1.1 Componentes Dentro del Alcance (In-Scope)
| Componente | Ubicación / Tecnología | Rol dentro del SaaS |
|---|---|---|
| **API Backend Multi-Tenant** | `apps/api` (NestJS 10, Prisma 6, Node.js 20) | Motor transaccional, autenticación JWT/PIN, RBAC, cobros, inventario, impresión y sincronización offline. |
| **Aplicación Web POS / Admin (PWA)** | `apps/web` (Next.js 14 App Router, IndexedDB, Service Worker) | Interfaz de comandero táctil, KDS, caja, inventario, configuración y operación offline temporal (máx. 12 h). |
| **Agente Local de Impresión** | `apps/print-agent` (Node.js 20, Servicio Windows) | Demonio instalado en la PC de caja del restaurante que descarga trabajos firmados y envía bytes ESC/POS por TCP 9100 o USB. |
| **Paquetes Compartidos de Dominio** | `packages/shared-types`, `packages/print` | Catálogo único de permisos RBAC, motor financiero decimal exacto (`ExactDecimal`) y renderer ESC/POS CP858 sin I/O. |
| **Base de Datos Relacional** | PostgreSQL 16 (`prisma/schema.prisma`, `prisma/migrations`) | Almacenamiento primario con aislamiento obligatorio por fila (`ENABLE` + `FORCE ROW LEVEL SECURITY`) bajo el rol sin privilegios `app_user`. |
| **Pasarela de Suscripciones (Subencargado)** | Stripe (`apps/api/src/modules/billing`) | Cobro recurrente de planes SaaS (`ESENCIAL`, `PRO`, `ENTERPRISE`), Checkout, Portal y webhooks firmados (`stripe_events`). |
| **Proveedores Proyectados de Infraestructura** | Hosting Cloud (PaaS/IaaS), PAC CFDI 4.0 y Correo Transaccional | Infraestructura de cómputo y base de datos administrada, proveedor autorizado de certificación (SAT) para Sprint 4 y envío de notificaciones. |
| **Pipeline de Integración Continua** | `.github/workflows/ci.yml` | Ejecución automatizada de linter, typecheck estricto, cobertura de pruebas, auditoría de secretos y meta-test RLS. |

### 1.2 Componentes Fuera del Alcance (Out-of-Scope)
1. **Terminales Punto de Venta Bancarias (TPV físicas) del restaurante:** El procesamiento de tarjetas de comensales ocurre en terminales bancarias externas del restaurante (Clip, Mercado Pago Point, terminal bancaria); GastroManager MX solo registra el monto y la referencia de autorización capturada por el cajero.
2. **Red Local (LAN/Wi-Fi) e impresoras físicas del restaurante:** La seguridad física del local del cliente, su módem/router y el cableado Ethernet hacia las impresoras térmicas son responsabilidad del restaurante (Titular/Responsable del negocio).
3. **Dispositivos personales (BYOD) no administrados de meseros o empleados:** El alcance de seguridad en tablets/móviles del cliente se limita al contenedor del navegador HTTPS, cookies `httpOnly` y la base IndexedDB efímera con caducidad de 12 horas.
4. **Sistemas contables o ERP externos del restaurante:** Sólo se incluye la exportación e interfaz de datos dentro de GastroManager MX.

---

## 2. Niveles de Clasificación de la Información

| Nivel | Definición | Criterio de Manejo |
|---|---|---|
| **Público** | Información divulgable sin riesgo (catálogo de planes SaaS, documentación comercial, plantillas de demostración). | Sin restricción de lectura; integridad protegida en control de versiones. |
| **Interno** | Documentación técnica, arquitectura, métricas agregadas sin datos de clientes, políticas operativas internas. | Acceso restringido a colaboradores autenticados en el repositorio. |
| **Confidencial** | Datos operativos de cada restaurante (ventas, recetas, costos CPP, turnos, cortes Z, personal, proveedores, RFC de facturación). | Aislamiento estricto por `tenant_id` (PostgreSQL RLS Forzado), transmisión por TLS 1.2+, acceso gobernado por `@RequirePermissions`. |
| **Restringido** | Secretos criptográficos (`JWT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`), hashes de contraseñas y PIN (`bcrypt`), credenciales de agentes (`SHA-256`), tokens de sesión. | Prohibido almacenar en texto plano, código fuente o logs; variables de entorno validadas al arranque; redacción obligatoria en logs. |

---

## 3. Inventario de Activos de Información

| ID | Activo | Ubicación | Propietario | Clasificación |
|---|---|---|---|---|
| **ACT-01** | Credenciales y Secretos de Plataforma (`JWT_SECRET`, `STRIPE_*`, `DATABASE_URL`) | Variables de entorno del servidor / Secret Manager | Ingeniería / DevSecOps | **Restringido** |
| **ACT-02** | Hashes de Autenticación y Sesiones (`personal.password_hash`, `personal.pin_acceso`, `refresh_tokens`, `print_agents.credential_hash`) | PostgreSQL (`personal`, `refresh_tokens`, `print_agents`) | Seguridad / Backend | **Restringido** |
| **ACT-03** | Datos Transaccionales del Restaurante (`ordenes`, `detalles_orden`, `pagos`, `turnos`, `caja_movimientos`, `descuentos`, `propinas`) | PostgreSQL (con RLS Forzado) + IndexedDB temporal (12 h) | Restaurante (Tenant) / Custodia SaaS | **Confidencial** |
| **ACT-04** | Catálogo, Recetas y Costos (`productos`, `producto_precio_historial`, `insumos`, `recetas`, `compras`, `movimientos_inventario`) | PostgreSQL (con RLS Forzado) | Restaurante (Tenant) / Custodia SaaS | **Confidencial** |
| **ACT-05** | Datos Fiscales de Clientes y Proveedores (`clientes_facturacion`, `proveedores`, `tenants.config_fiscal`) | PostgreSQL (con RLS Forzado) | Restaurante (Tenant) / Custodia SaaS | **Confidencial** |
| **ACT-06** | Bitácora de Auditoría (`audit_log`) y Registro de Aceptación Legal (`aceptaciones_legales`) | PostgreSQL (Tablas Append-Only con RLS) | Oficial de Seguridad / Legal | **Confidencial** |
| **ACT-07** | Código Fuente, Migraciones SQL y Configuración CI (`apps/*`, `packages/*`, `prisma/*`, `.github/*`) | Repositorio Git | Ingeniería | **Interno** |
| **ACT-08** | Catálogo de Planes y Documentación Comercial/Legal Pública (`packages/shared-types/src/plans.ts`, `docs/legal/*`) | Repositorio / Aplicación Web | Producto / Legal | **Público** |

---

## 4. Inventario de Datos Personales Tratados (LFPDPPP — México)

| Sujeto Titular | Datos Personales Recabados | Categoría (LFPDPPP) | Rol de GastroManager MX | Finalidad Primaria del Tratamiento | Clasificación |
|---|---|---|---|---|---|
| **Representante / Dueño del Restaurante (Cliente SaaS)** | Nombre completo, nombre comercial, correo electrónico, datos de suscripción (`stripeCustomerId`), IP de aceptación legal. | Identificación, contacto y patrimoniales/facturación SaaS (No sensibles). | **Responsable** del tratamiento | Alta de cuenta SaaS, gestión de suscripción, cobro del servicio y cumplimiento contractual/legal. | **Confidencial** |
| **Personal del Restaurante (`personal`)** | Nombre completo (`nombreCompleto`), nombre de usuario (`username`), rol operativo, registro de turnos, ventas, propinas y bitácora de acciones (`audit_log`). | Identificación y laborales internos del restaurante (No sensibles). | **Encargado** del tratamiento (por cuenta del Restaurante) | Control de acceso al POS/KDS, asignación de mesas, cálculo de propinas, arqueo de caja y trazabilidad operativa. | **Confidencial** |
| **Personal del Restaurante (Credenciales)** | Hash `bcrypt` de contraseña (`passwordHash`) y hash `bcrypt` de PIN de 4–6 dígitos (`pinAcceso`). | Autenticación (No almacena datos biométricos ni texto plano). | **Encargado** del tratamiento | Verificación de identidad en login y autorización de descuentos/cancelaciones con PIN de supervisor. | **Restringido** |
| **Comensales / Clientes Fiscales del Restaurante (`clientes_facturacion`)** | RFC (`rfc`), Razón Social (`razonSocial`), Régimen Fiscal (`regimenFiscal`), Código Postal (`codigoPostal`), Correo electrónico (`correo`), Uso de CFDI (`usoCfdi`). | Identificación y datos fiscales para facturación CFDI 4.0 (No sensibles). | **Encargado** del tratamiento (por cuenta del Restaurante) | Emisión y envío de Comprobantes Fiscales Digitales por Internet (CFDI) solicitados por el comensal al restaurante. | **Confidencial** |
| **Proveedores de Insumos del Restaurante (`proveedores`)** | Nombre o razón social (`nombre`), RFC (`rfc`), nombre de contacto (`contacto`), teléfono (`telefono`) y correo (`email`). | Identificación y contacto comercial (No sensibles). | **Encargado** del tratamiento (por cuenta del Restaurante) | Registro de compras de insumos, cuentas por pagar operativas y trazabilidad de inventario. | **Confidencial** |

> **Nota sobre Datos Personales Sensibles:** GastroManager MX **no recaba ni trata datos personales sensibles** (origen racial o étnico, estado de salud, información genética, creencias religiosas, filosóficas y morales, afiliación sindical, opiniones políticas o preferencia sexual) ni almacena números completos de tarjetas bancarias (PAN/CVV), delegando el procesamiento de pagos de suscripción íntegramente a **Stripe** (certificado PCI-DSS Nivel 1).
