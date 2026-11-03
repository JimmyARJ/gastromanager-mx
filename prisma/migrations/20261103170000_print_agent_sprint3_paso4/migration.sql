-- =====================================================================
-- SPRINT 3 PASO 4: Tabla print_agents con RLS y Funciones SECURITY DEFINER
-- =====================================================================

CREATE TABLE IF NOT EXISTS "print_agents" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "nombre" VARCHAR(80) NOT NULL,
  "pairing_code_hash" VARCHAR(128),
  "pairing_expires_at" TIMESTAMPTZ,
  "credential_hash" VARCHAR(128),
  "estado" VARCHAR(30) NOT NULL DEFAULT 'PENDIENTE_EMPAREJAR',
  "ultimo_seen" TIMESTAMPTZ,
  "version" VARCHAR(30),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "print_agents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "print_agents_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "print_agents_pairing_code_hash_key"
  ON "print_agents"("pairing_code_hash");

CREATE UNIQUE INDEX IF NOT EXISTS "print_agents_credential_hash_key"
  ON "print_agents"("credential_hash");

CREATE INDEX IF NOT EXISTS "print_agents_tenant_id_idx"
  ON "print_agents"("tenant_id");

ALTER TABLE "print_agents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "print_agents" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_print_agents" ON "print_agents";
CREATE POLICY "tenant_isolation_print_agents" ON "print_agents"
  AS PERMISSIVE FOR ALL TO public
  USING ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON "print_agents" TO app_user;

-- Funcion SECURITY DEFINER para buscar emparejamiento pendiente por hash de codigo de un solo uso
CREATE OR REPLACE FUNCTION public.app_find_agent_by_pairing_code(p_code_hash text)
RETURNS TABLE(id uuid, tenant_id uuid, nombre text, estado text, pairing_expires_at timestamptz)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pa.id, pa.tenant_id, pa.nombre::text, pa.estado::text, pa.pairing_expires_at
  FROM public.print_agents pa
  WHERE pa.pairing_code_hash = p_code_hash
    AND pa.estado = 'PENDIENTE_EMPAREJAR'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_find_agent_by_pairing_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_find_agent_by_pairing_code(text) TO app_user;

-- Funcion SECURITY DEFINER para autenticar credencial del agente local sin conocer previamente el tenant_id
CREATE OR REPLACE FUNCTION public.app_authenticate_print_agent(p_credential_hash text)
RETURNS TABLE(id uuid, tenant_id uuid, nombre text, estado text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pa.id, pa.tenant_id, pa.nombre::text, pa.estado::text
  FROM public.print_agents pa
  WHERE pa.credential_hash = p_credential_hash
    AND pa.estado = 'ACTIVO'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_authenticate_print_agent(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_authenticate_print_agent(text) TO app_user;
