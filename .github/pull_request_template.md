## Descripción del Cambio
- **Sprint / Ticket:** 
- **ADR relacionado (si aplica):** 

## Checklist Obligatorio de Calidad y Seguridad (IEEE 730 / ISO 25010)
- [ ] **Aislamiento Multi-Tenant (RLS):** Si se agregó o modificó una tabla con `tenant_id`, ¿incluye `ENABLE` + `FORCE ROW LEVEL SECURITY` y pasa `apps/api/test/rls.e2e-spec.ts`?
- [ ] **Autorización RBAC:** ¿Todo endpoint nuevo declara `@RequirePermissions(...)` (o `@Public()` justificado) y está documentado en `docs/RBAC.md`?
- [ ] **Exactitud Financiera:** ¿Todo cálculo de dinero o inventario usa `Decimal` / `ExactDecimal` (cero `Number`)?
- [ ] **Auditoría y Privacidad:** ¿Las acciones sensibles llaman a `AuditService.record` y ningún log expone secretos, tokens, PINs ni RFC completos?
- [ ] **Calidad y Ratchet:** ¿Pasan `node scripts/check-bom.js`, `pnpm lint` y `pnpm quality:gate` con cobertura >= 80 % en módulos críticos?
