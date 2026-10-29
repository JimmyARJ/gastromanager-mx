-- =====================================================================
-- SPRINT 3 PASO 2: Modelo Impresora extendido, Ruteo por Estacion y Cola PrintJob con RLS
-- =====================================================================

-- 1. Configuracion de impresion automatica en tenants
ALTER TABLE "tenants"
  ADD COLUMN IF NOT EXISTS "impresion_auto_comanda" BOOLEAN NOT NULL DEFAULT true;

-- 2. Evolucion de tabla impresoras (conexion, ancho_mm, es_predeterminada, estado_conexion, ultimo_heartbeat)
ALTER TABLE "impresoras"
  ADD COLUMN IF NOT EXISTS "conexion" VARCHAR(20) NOT NULL DEFAULT 'red',
  ADD COLUMN IF NOT EXISTS "usb_dispositivo" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "ancho_mm" INTEGER NOT NULL DEFAULT 80,
  ADD COLUMN IF NOT EXISTS "es_predeterminada" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "estado_conexion" VARCHAR(20) NOT NULL DEFAULT 'desconectada',
  ADD COLUMN IF NOT EXISTS "ultimo_heartbeat" TIMESTAMPTZ,
  ALTER COLUMN "puerto" SET DEFAULT 9100;

-- 3. Tabla print_jobs con RLS e idempotencia por (tenant_id, tipo, referencia, impresora_id)
CREATE TABLE IF NOT EXISTS "print_jobs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "impresora_id" INTEGER NOT NULL,
  "tipo" VARCHAR(20) NOT NULL,
  "referencia" VARCHAR(120) NOT NULL,
  "orden_id" BIGINT,
  "ronda" INTEGER,
  "turno_id" INTEGER,
  "estado" VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
  "intentos" INTEGER NOT NULL DEFAULT 0,
  "error" TEXT,
  "es_reimpresion" BOOLEAN NOT NULL DEFAULT false,
  "payload" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "print_jobs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "print_jobs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "print_jobs_impresora_id_fkey" FOREIGN KEY ("impresora_id") REFERENCES "impresoras"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "print_jobs_tenant_id_tipo_referencia_impresora_id_key"
  ON "print_jobs"("tenant_id", "tipo", "referencia", "impresora_id");

CREATE INDEX IF NOT EXISTS "print_jobs_tenant_id_estado_created_at_idx"
  ON "print_jobs"("tenant_id", "estado", "created_at");

CREATE INDEX IF NOT EXISTS "print_jobs_impresora_id_estado_idx"
  ON "print_jobs"("impresora_id", "estado");

ALTER TABLE "print_jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "print_jobs" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_print_jobs" ON "print_jobs";
CREATE POLICY "tenant_isolation_print_jobs" ON "print_jobs"
  AS PERMISSIVE FOR ALL TO public
  USING ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON "print_jobs" TO app_user;

-- 4. Migracion de datos: agregar permisos de impresion a roles existentes (gerente, cajero, mesero)
UPDATE "roles"
SET "permisos" = (
  SELECT jsonb_agg(DISTINCT elem)
  FROM jsonb_array_elements_text(
    "permisos" || '["impresoras:ver","impresoras:configurar","imprimir:reimprimir"]'::jsonb
  ) AS elem
)
WHERE "nombre" = 'gerente' AND "es_sistema" = true;

UPDATE "roles"
SET "permisos" = (
  SELECT jsonb_agg(DISTINCT elem)
  FROM jsonb_array_elements_text(
    "permisos" || '["impresoras:ver","imprimir:reimprimir"]'::jsonb
  ) AS elem
)
WHERE "nombre" = 'cajero' AND "es_sistema" = true;

UPDATE "roles"
SET "permisos" = (
  SELECT jsonb_agg(DISTINCT elem)
  FROM jsonb_array_elements_text(
    "permisos" || '["impresoras:ver"]'::jsonb
  ) AS elem
)
WHERE "nombre" = 'mesero' AND "es_sistema" = true;
