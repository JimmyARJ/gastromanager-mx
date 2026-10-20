-- =====================================================================
-- SPRINT 2 PASO 1: Dominio de Suscripcion, Planes y Permisos de Billing
-- =====================================================================

ALTER TABLE "subscriptions"
  ALTER COLUMN "plan" SET DEFAULT 'PRO',
  ALTER COLUMN "status" SET DEFAULT 'trialing',
  ALTER COLUMN "period_start" SET DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "period_end" SET DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "monthly_price" SET DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "estado" VARCHAR(20) NOT NULL DEFAULT 'TRIALING',
  ADD COLUMN IF NOT EXISTS "intervalo" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "stripe_customer_id" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "stripe_subscription_id" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "trial_ends_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "current_period_end" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "grace_until" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS "subscriptions_stripe_customer_id_idx"
  ON "subscriptions" ("stripe_customer_id");

CREATE INDEX IF NOT EXISTS "subscriptions_stripe_subscription_id_idx"
  ON "subscriptions" ("stripe_subscription_id");

ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "subscriptions";
CREATE POLICY tenant_isolation ON "subscriptions"
  FOR ALL
  USING (tenant_id = app_current_tenant())
  WITH CHECK (tenant_id = app_current_tenant());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "subscriptions" TO app_user;

-- Sembrar registro de suscripcion TRIALING de 14 dias para tenants existentes sin suscripcion
INSERT INTO "subscriptions" (
  "id",
  "tenant_id",
  "plan",
  "status",
  "estado",
  "trial_ends_at",
  "grace_until",
  "period_start",
  "period_end",
  "monthly_price"
)
SELECT
  gen_random_uuid(),
  t.id,
  'PRO',
  'trialing',
  'TRIALING',
  COALESCE(t.trial_ends_at, t.created_at + INTERVAL '14 days'),
  COALESCE(t.trial_ends_at, t.created_at + INTERVAL '14 days') + INTERVAL '7 days',
  t.created_at,
  COALESCE(t.trial_ends_at, t.created_at + INTERVAL '14 days'),
  0
FROM "tenants" t
WHERE NOT EXISTS (
  SELECT 1 FROM "subscriptions" s WHERE s.tenant_id = t.id
);

-- Migracion de datos: agregar permiso billing:ver al rol gerente existente
UPDATE "roles"
SET "permisos" = "permisos" || '["billing:ver"]'::jsonb
WHERE "nombre" = 'gerente'
  AND NOT ("permisos" @> '["billing:ver"]'::jsonb);
