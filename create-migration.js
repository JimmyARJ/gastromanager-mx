const fs = require('fs');
const path = require('path');
const dir = 'prisma/migrations/20261005160000_rls_isolate_tenants';
fs.mkdirSync(dir, { recursive: true });
const sql = 
-- Aislamiento de la tabla Tenant
ALTER TABLE "Tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Tenant" FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_select ON "Tenant" FOR SELECT
    USING (id = app_current_tenant());

CREATE POLICY tenant_isolation_update ON "Tenant" FOR UPDATE
    USING (id = app_current_tenant())
    WITH CHECK (id = app_current_tenant());

CREATE POLICY tenant_isolation_insert ON "Tenant" FOR INSERT
    WITH CHECK (id = app_current_tenant());

-- Función SECURITY DEFINER para login/registro
CREATE OR REPLACE FUNCTION app_find_tenant_by_slug(p_slug text)
RETURNS TABLE (
    id uuid,
    nombre varchar,
    slug varchar,
    activo boolean,
    plan varchar,
    "trialEndsAt" timestamp(3) without time zone
)
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS \\\$\\\$
BEGIN
    RETURN QUERY 
    SELECT t.id, t.nombre, t.slug, t.activo, t.plan, t."trialEndsAt"
    FROM "Tenant" t
    WHERE t.slug = p_slug
    LIMIT 1;
END;
\\\$\\\$;

REVOKE ALL ON FUNCTION app_find_tenant_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_find_tenant_by_slug(text) TO app_user;
;
fs.writeFileSync(path.join(dir, 'migration.sql'), sql, 'utf8');
