# Reporte SPRINT 0 — Fundación Production-Ready

## Resumen Ejecutivo
Se logró refactorizar la base del sistema aislando completamente los recursos por Tenant a nivel Base de Datos (PostgreSQL RLS), asegurando el motor financiero e integrando seguridad anti-manipulación. 

### Bugs Descubiertos y Corregidos
1. **Fuga de Datos (Tenant Leak)**: La tabla 	enants y varios selects filtraban los datos al no tener RLS ni utilizar la transacción enlazada del CLS. Corregido aislando tablas y removiendo el x-tenant-id de los headers (mitigando spoofing).
2. **Folios Duplicados (Math.random)**: Corregido implementando concurrencia estricta (FOR UPDATE) en una tabla atómica olio_counters.
3. **Cobros Dobles**: Mitigado con la adopción de idempotency_key en los pagos (POST /pagos).
4. **Timing Attacks en el PIN**: Ahora se utilizan hashes Dummies de *bcrypt* y existe un bloqueo temporal por fuerza bruta tras 5 intentos fallidos.

### Deuda Técnica Aceptada (ADR 001)
- Los JWT se siguen almacenando en contexto de Frontend y carecen de estrategia de Refresh Token para simplificar la primera fase de desarrollo.
- IEPS e Impuestos Locales han sido colapsados por ahora bajo iva_tasa estándar o absorbidos por los productos, según la regla financiera actual del sprint.

### Cobertura Final
El monorepo (	urbo run build test typecheck lint) ejecuta sin errores en toda la cadena. No existen tipos ny inseguros recién introducidos.
