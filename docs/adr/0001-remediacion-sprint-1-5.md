# ADR 0001: Remediación de Seguridad, RLS y Exactitud Contable (Sprint 1.5)

- **Estado:** Aceptado e Implementado
- **Fecha:** 2026-10-20
- **Contexto:** Auditoría técnica posterior a los Sprints 0 y 1 de GastroManager MX.

## Contexto y Problemas Detectados

Durante la verificación de los Sprints 0 y 1 se identificaron hallazgos críticos que comprometían la seguridad multi-tenant y la cuadratura financiera:

1. **Aislamiento SSE (`GET /realtime/stream`):** El endpoint recibía `tenantId` por `@Query('tenantId')` sin `AuthGuard`, permitiendo suscribirse a eventos de cualquier restaurante.
2. **Rotación de Refresh Tokens (`POST /auth/refresh`):** El modelo `RefreshToken` generaba un UUID aleatorio en lugar de persistir el `jti` (`rtId`) firmado dentro del JWT, haciendo que `findUnique({ where: { id: payload.jti } })` fallara siempre. Además, lanzar `UnauthorizedException` dentro de `prisma.runAsTenant()` revertía la transacción que revocaba la familia de tokens o incrementaba `intentosFallidos` de PIN.
3. **Autenticación por PIN (`POST /auth/pin`):** Comparaba el PIN contra `user.passwordHash` en lugar de `user.pinAcceso`.
4. **Fuga de Tokens en Body HTTP:** `AuthController` devolvía `accessToken` y `refreshToken` en el JSON además de las cookies `httpOnly`.
5. **`PermissionsGuard` y `AuditService` bajo `FORCE ROW LEVEL SECURITY`:** Consultaban `roles` e insertaban en `audit_log` fuera de `prisma.runAsTenant()`, fallando o quedando bloqueados por la política RLS.
6. **Precios de Modificadores y Descuentos en Órdenes:**
   - Los modificadores permitían inyección de precios desde el cliente.
   - `autorizarDescuento` guardaba el descuento pero no recalculaba `subtotal`, `impuestos` ni `total`.
   - `cerrarOrden` permitía cerrar cuentas con saldo pendiente (`pagado < total`).
   - `cancelarOrden` permitía cancelar órdenes que ya tenían pagos cobrados.
   - La generación de folios usaba `findUnique` + `create/update` no atómico bajo concurrencia.

## Decisiones

1. **Identidad de Tenant Exclusiva desde JWT (`httpOnly`):**
   - `RealtimeController` está protegido por `@UseGuards(AuthGuard, PermissionsGuard)` y obtiene `tenantId` exclusivamente de `req.user.tenantId`.
   - `AuthController` nunca incluye tokens JWT en el cuerpo JSON de respuesta; viajan únicamente en cookies `httpOnly`.
2. **Persistencia de Seguridad antes de Excepciones HTTP:**
   - `AuthService` ejecuta la revocación de familias de `RefreshToken` y el conteo de `intentosFallidos` de PIN dentro de `runAsTenant` devolviendo un estado discriminado, para que la transacción haga `COMMIT` antes de lanzar `UnauthorizedException`.
3. **Catálogo como Única Fuente de Verdad de Precios:**
   - `CreateDetalleOrdenDto` recibe `modificadorOpcionIds: number[]`. El servidor consulta `ModificadorOpcion` filtrando por `tenantId` y guarda un snapshot JSON inmutable en `DetalleOrden`.
   - `calcularTotalesOrden` (`Prisma.Decimal`) recalcula `subtotal`, `descuento`, `impuestos` y `total` tanto al crear/agregar platillos como al autorizar descuentos, garantizando `subtotal + impuestos === total`.
4. **Invariantes de Orden, Pagos y Turno:**
   - Folio secuencial diario por restaurante mediante `INSERT INTO folios_secuencia ... ON CONFLICT (tenant_id, fecha) DO UPDATE SET ultimo_numero = folios_secuencia.ultimo_numero + 1 RETURNING ultimo_numero`.
   - Bloqueo pesimista `SELECT ... FOR UPDATE` sobre `ordenes` al cobrar/cerrar y sobre `turnos` al cerrar el corte Z.
   - Trigger `trg_turnos_immutable_when_closed` en PostgreSQL que impide modificar o eliminar un turno con `estado = 'cerrado'`.
   - Índice único compuesto por restaurante `pagos_tenant_id_idempotency_key_key` (`tenant_id, idempotency_key`).
5. **TypeScript Estricto y Codificación UTF-8 sin BOM:**
   - `strict: true` habilitado en `apps/api/tsconfig.json` y `apps/web/tsconfig.json`, con cero usos de `any`, `@ts-ignore` o `as unknown as`.
   - Hook `pre-commit` y `scripts/check-bom.js` verifican que ningún archivo contenga BOM UTF-8 (`EF BB BF`) ni UTF-16 (`FF FE` / `FE FF`).
