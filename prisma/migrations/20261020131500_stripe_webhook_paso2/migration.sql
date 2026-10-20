-- =====================================================================
-- SPRINT 2 PASO 2: Tabla idempotente stripe_events y funcion SECURITY DEFINER
-- =====================================================================

CREATE TABLE IF NOT EXISTS "stripe_events" (
  "id" VARCHAR(100) PRIMARY KEY,
  "tipo" VARCHAR(100) NOT NULL,
  "procesado_en" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

REVOKE ALL ON TABLE "stripe_events" FROM PUBLIC;
REVOKE ALL ON TABLE "stripe_events" FROM app_user;
GRANT SELECT, INSERT ON TABLE "stripe_events" TO app_user;

CREATE OR REPLACE FUNCTION public.app_find_tenant_by_stripe_customer(p_customer_id text)
RETURNS TABLE(tenant_id uuid)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.tenant_id
  FROM public.subscriptions s
  WHERE s.stripe_customer_id = p_customer_id
  ORDER BY s.created_at DESC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_find_tenant_by_stripe_customer(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_find_tenant_by_stripe_customer(text) TO app_user;
