-- Sprint 3 Paso 6: Sincronización Offline, Historial de Precios e Idempotencia de Outbox

ALTER TABLE "tenants"
  ADD COLUMN IF NOT EXISTS "catalogo_version" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "ordenes"
  ADD COLUMN IF NOT EXISTS "client_uuid" UUID,
  ADD COLUMN IF NOT EXISTS "folio_provisional" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "motivo_revision" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "ordenes_tenant_id_client_uuid_key"
  ON "ordenes"("tenant_id", "client_uuid");

ALTER TABLE "detalles_orden"
  ADD COLUMN IF NOT EXISTS "client_uuid" UUID,
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

CREATE UNIQUE INDEX IF NOT EXISTS "detalles_orden_orden_id_client_uuid_key"
  ON "detalles_orden"("orden_id", "client_uuid");

-- Tabla de Historial de Precios de Productos con RLS
CREATE TABLE IF NOT EXISTS "producto_precio_historial" (
  "id" SERIAL NOT NULL,
  "tenant_id" UUID NOT NULL,
  "producto_id" INTEGER NOT NULL,
  "precio" DECIMAL(10,2) NOT NULL,
  "catalogo_version" INTEGER NOT NULL DEFAULT 1,
  "vigente_desde" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "vigente_hasta" TIMESTAMPTZ,

  CONSTRAINT "producto_precio_historial_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "producto_precio_historial_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "producto_precio_historial_producto_id_fkey"
    FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "producto_precio_historial_tenant_id_producto_id_idx"
  ON "producto_precio_historial"("tenant_id", "producto_id");

ALTER TABLE "producto_precio_historial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "producto_precio_historial" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_policy" ON "producto_precio_historial";
CREATE POLICY "tenant_isolation_policy" ON "producto_precio_historial"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Sembrar historial base para productos existentes
INSERT INTO "producto_precio_historial" ("tenant_id", "producto_id", "precio", "catalogo_version", "vigente_desde")
SELECT p."tenant_id", p."id", p."precio", 1, p."created_at"
FROM "productos" p
WHERE NOT EXISTS (
  SELECT 1 FROM "producto_precio_historial" h WHERE h."producto_id" = p."id"
);

-- Tabla de Mutaciones Offline (Outbox Idempotency) con RLS
CREATE TABLE IF NOT EXISTS "offline_mutaciones" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "idempotency_key" VARCHAR(120) NOT NULL,
  "client_orden_uuid" UUID,
  "orden_id" BIGINT,
  "tipo" VARCHAR(40) NOT NULL,
  "estatus" VARCHAR(30) NOT NULL DEFAULT 'APLICADA',
  "advertencia" TEXT,
  "respuesta" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "offline_mutaciones_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "offline_mutaciones_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "offline_mutaciones_tenant_id_idempotency_key_key"
  ON "offline_mutaciones"("tenant_id", "idempotency_key");

CREATE INDEX IF NOT EXISTS "offline_mutaciones_tenant_id_estatus_idx"
  ON "offline_mutaciones"("tenant_id", "estatus");

ALTER TABLE "offline_mutaciones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "offline_mutaciones" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_policy" ON "offline_mutaciones";
CREATE POLICY "tenant_isolation_policy" ON "offline_mutaciones"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "producto_precio_historial" TO app_user;
    GRANT USAGE, SELECT ON SEQUENCE "producto_precio_historial_id_seq" TO app_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "offline_mutaciones" TO app_user;
  END IF;
END
$$;
