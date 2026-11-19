-- Sprint 4 Paso 3 & 4: Comprobantes CFDI 4.0 inmutables (sin DELETE), cola idempotente Postgres y función SECURITY DEFINER para autofactura

CREATE TABLE IF NOT EXISTS "cfdis" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "orden_id" BIGINT,
  "tipo" VARCHAR(20) NOT NULL,
  "estado" VARCHAR(25) NOT NULL DEFAULT 'PENDIENTE',
  "referencia_idempotencia" VARCHAR(120) NOT NULL,
  "serie" VARCHAR(10) NOT NULL,
  "folio_fiscal" INTEGER NOT NULL,
  "uuid_fiscal" VARCHAR(40),
  "forma_pago" VARCHAR(5) NOT NULL,
  "metodo_pago" VARCHAR(5) NOT NULL DEFAULT 'PUE',
  "receptor_rfc" VARCHAR(13) NOT NULL,
  "receptor_nombre" VARCHAR(255) NOT NULL,
  "receptor_snapshot" JSONB NOT NULL,
  "payload_snapshot" JSONB NOT NULL,
  "subtotal" DECIMAL(12,2) NOT NULL,
  "descuento" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "impuestos" DECIMAL(12,2) NOT NULL,
  "total" DECIMAL(12,2) NOT NULL,
  "xml_content" TEXT,
  "xml_sha256" VARCHAR(64),
  "pdf_base64" TEXT,
  "periodo_global" JSONB,
  "motivo_cancelacion" VARCHAR(2),
  "folio_sustitucion" VARCHAR(40),
  "acuse_cancelacion_xml" TEXT,
  "fecha_cancelacion" TIMESTAMPTZ,
  "intentos" INTEGER NOT NULL DEFAULT 0,
  "ultimo_error_codigo" VARCHAR(60),
  "ultimo_error_mensaje" TEXT,
  "resultado_incierto" BOOLEAN NOT NULL DEFAULT false,
  "fecha_timbrado" TIMESTAMPTZ,
  "emitido_por" INTEGER,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "cfdis_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cfdis_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "cfdis_orden_id_fkey"
    FOREIGN KEY ("orden_id") REFERENCES "ordenes"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "cfdis_referencia_idempotencia_key"
  ON "cfdis"("referencia_idempotencia");

CREATE UNIQUE INDEX IF NOT EXISTS "cfdis_uuid_fiscal_key"
  ON "cfdis"("uuid_fiscal") WHERE "uuid_fiscal" IS NOT NULL;

-- Restricción única parcial: impide dos CFDI individuales activos para la misma orden
CREATE UNIQUE INDEX IF NOT EXISTS "cfdis_tenant_orden_activo_uniq"
  ON "cfdis"("tenant_id", "orden_id")
  WHERE "tipo" = 'INDIVIDUAL'
    AND "orden_id" IS NOT NULL
    AND "estado" IN ('PENDIENTE', 'TIMBRADO', 'PENDIENTE_CANCELACION');

CREATE INDEX IF NOT EXISTS "cfdis_tenant_id_estado_created_at_idx"
  ON "cfdis"("tenant_id", "estado", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "cfdis_tenant_id_receptor_rfc_idx"
  ON "cfdis"("tenant_id", "receptor_rfc");

ALTER TABLE "cfdis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cfdis" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_policy" ON "cfdis";
CREATE POLICY "tenant_isolation_policy" ON "cfdis"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Tabla puente entre Facturas Globales y Órdenes incluidas (con RLS)
CREATE TABLE IF NOT EXISTS "cfdi_ordenes" (
  "id" BIGSERIAL NOT NULL,
  "tenant_id" UUID NOT NULL,
  "cfdi_id" UUID NOT NULL,
  "orden_id" BIGINT NOT NULL,
  "activa" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "cfdi_ordenes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cfdi_ordenes_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "cfdi_ordenes_cfdi_id_fkey"
    FOREIGN KEY ("cfdi_id") REFERENCES "cfdis"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "cfdi_ordenes_orden_id_fkey"
    FOREIGN KEY ("orden_id") REFERENCES "ordenes"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "cfdi_ordenes_cfdi_id_orden_id_key"
  ON "cfdi_ordenes"("cfdi_id", "orden_id");

-- Impide que una orden quede incluida simultáneamente en dos facturas globales activas
CREATE UNIQUE INDEX IF NOT EXISTS "cfdi_ordenes_tenant_orden_activa_uniq"
  ON "cfdi_ordenes"("tenant_id", "orden_id")
  WHERE "activa" = true;

CREATE INDEX IF NOT EXISTS "cfdi_ordenes_tenant_id_orden_id_activa_idx"
  ON "cfdi_ordenes"("tenant_id", "orden_id", "activa");

ALTER TABLE "cfdi_ordenes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cfdi_ordenes" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_policy" ON "cfdi_ordenes";
CREATE POLICY "tenant_isolation_policy" ON "cfdi_ordenes"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Cola idempotente de timbrado respaldada en PostgreSQL (FOR UPDATE SKIP LOCKED)
CREATE TABLE IF NOT EXISTS "cfdi_jobs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "cfdi_id" UUID NOT NULL,
  "estado" VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
  "intentos" INTEGER NOT NULL DEFAULT 0,
  "max_intentos" INTEGER NOT NULL DEFAULT 5,
  "proximo_intento_en" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ultimo_error" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "cfdi_jobs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cfdi_jobs_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "cfdi_jobs_cfdi_id_fkey"
    FOREIGN KEY ("cfdi_id") REFERENCES "cfdis"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "cfdi_jobs_cfdi_id_key"
  ON "cfdi_jobs"("cfdi_id");

CREATE INDEX IF NOT EXISTS "cfdi_jobs_tenant_id_estado_proximo_intento_en_idx"
  ON "cfdi_jobs"("tenant_id", "estado", "proximo_intento_en");

ALTER TABLE "cfdi_jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cfdi_jobs" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_policy" ON "cfdi_jobs";
CREATE POLICY "tenant_isolation_policy" ON "cfdi_jobs"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Función SECURITY DEFINER mínima para resolver tenant y existencia de ticket desde QR firmado (sin sesión)
-- Justificación: igual que app_find_tenant_by_slug en login, el comensal público no tiene JWT;
-- la firma HMAC se valida antes de invocar esta función, y solo devuelve metadatos mínimos de enrutamiento.
CREATE OR REPLACE FUNCTION app_resolve_ticket_for_autofactura(p_tenant_id uuid, p_orden_id bigint)
RETURNS TABLE (
  tenant_id uuid,
  tenant_activo boolean,
  orden_id bigint,
  estatus varchar
)
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT o.tenant_id, t.activo, o.id, o.estatus
  FROM "ordenes" o
  INNER JOIN "tenants" t ON t.id = o.tenant_id
  WHERE o.tenant_id = p_tenant_id
    AND o.id = p_orden_id
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION app_resolve_ticket_for_autofactura(uuid, bigint) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    -- Conservación legal: app_user nunca puede hacer DELETE sobre cfdis ni cfdi_ordenes
    GRANT SELECT, INSERT, UPDATE ON TABLE "cfdis" TO app_user;
    REVOKE DELETE ON TABLE "cfdis" FROM app_user;
    GRANT SELECT, INSERT, UPDATE ON TABLE "cfdi_ordenes" TO app_user;
    REVOKE DELETE ON TABLE "cfdi_ordenes" FROM app_user;
    GRANT USAGE, SELECT ON SEQUENCE "cfdi_ordenes_id_seq" TO app_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "cfdi_jobs" TO app_user;
    GRANT EXECUTE ON FUNCTION app_resolve_ticket_for_autofactura(uuid, bigint) TO app_user;
  END IF;
END
$$;
