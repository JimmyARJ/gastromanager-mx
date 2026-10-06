-- Aislamiento de la tabla tenants
ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenants" FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_select ON "tenants" FOR SELECT
    USING (id = app_current_tenant());

CREATE POLICY tenant_isolation_update ON "tenants" FOR UPDATE
    USING (id = app_current_tenant())
    WITH CHECK (id = app_current_tenant());

CREATE POLICY tenant_isolation_insert ON "tenants" FOR INSERT
    WITH CHECK (id = app_current_tenant());

-- FunciÃ³n SECURITY DEFINER para login/registro
CREATE OR REPLACE FUNCTION app_find_tenant_by_slug(p_slug text)
RETURNS TABLE (
    id uuid,
    nombre varchar,
    slug varchar,
    activo boolean,
    plan varchar,
    "trialEndsAt" timestamp(3) with time zone
)
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY 
    SELECT t.id, t.nombre, t.slug, t.activo, t.plan, t.trial_ends_at
    FROM "tenants" t
    WHERE t.slug = p_slug
    LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION app_find_tenant_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_find_tenant_by_slug(text) TO app_user;
