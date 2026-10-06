# Reporte de Reconocimiento — SPRINT 1

## Estado de la Base de Código
- El repositorio parte de la integración de Sprint 0 (main).
- Todas las validaciones (Lint, Typecheck, Tests E2E) ejecutan sin errores.
- Los mecanismos de seguridad (PostgreSQL RLS en modelo FORCE y el guard PermissionsGuard) estA!n activos.

## Hallazgos del Esquema de Datos (Prisma)
1. **Módulos Existentes**: Turno, Mesa, Orden, DetalleOrden, Pago, Descuento.
2. **Entidades Faltantes a Modelar**:
   - RefreshToken: Crítico para el Paso 1 (Sesiones por Cookie httpOnly).
   - CajaMovimiento: Necesario para el Paso 3 (Registro de retiros/ingresos en caja).
   - EstacionCocina (Opcional/Faltante): Evaluable para el filtrado del KDS (Paso 4).
3. **Refactorización Necesaria**:
   - DetalleOrden requerirá campos de estado (PENDIENTE, PREPARANDO, LISTO, SERVIDO), rondas y marcas de tiempo (horaInicio, horaListo, 	iempoPreparacion) para analítica del Paso 4.
   - Turno debe ampliarse para albergar el desglose del cierre Z (esperado, físico, diferencias, ingresos y retiros).

## Plan de Acción Aprobado
1. **Sesiones y Auth**: Migrar de localStorage a Cookies httpOnly + SameSite=Lax con familia de Refresh Tokens rotatorios (Paso 1).
2. **Autorización**: Actualizar el diccionario centralizado de ROLES_DEFAULT (Paso 2).
3. **Backend Central**: Implementar la inmutabilidad de turnos y lógica de cortes de caja (Paso 3) y comandas por ronda (Paso 4).
4. **Validaciones Transversales**: Integrar autorizaciones de Supervisor vAa dummy hashes y SSE aislados por RLS (Pasos 5 y 6).
5. **Frontend**: Implementar Puntos de Venta (POS) idempotentes y KDS touch-first (Pasos 7-8).
