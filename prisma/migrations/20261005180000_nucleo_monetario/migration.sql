-- Agregar iva_tasa a tenants
ALTER TABLE "tenants" ADD COLUMN "iva_tasa" DECIMAL(5,4) NOT NULL DEFAULT 0.16;

-- Agregar clave de idempotencia a pagos (Paso 4)
ALTER TABLE "pagos" ADD COLUMN "idempotency_key" VARCHAR(100);
CREATE UNIQUE INDEX "pagos_idempotency_key_key" ON "pagos"("idempotency_key");

-- Crear índice único para folios si no existe
CREATE UNIQUE INDEX IF NOT EXISTS "ordenes_tenant_id_folio_key" ON "ordenes"("tenant_id", "folio");

-- Tabla folio_counters
CREATE TABLE "folio_counters" (
    "tenant_id" UUID NOT NULL,
    "ultimo" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "folio_counters_pkey" PRIMARY KEY ("tenant_id")
);

-- RLS estricto para folio_counters
ALTER TABLE "folio_counters" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "folio_counters" FORCE ROW LEVEL SECURITY;

CREATE POLICY folio_counters_isolation_select ON "folio_counters" 
    FOR SELECT USING (tenant_id = app_current_tenant());

CREATE POLICY folio_counters_isolation_update ON "folio_counters" 
    FOR UPDATE USING (tenant_id = app_current_tenant()) 
    WITH CHECK (tenant_id = app_current_tenant());

CREATE POLICY folio_counters_isolation_insert ON "folio_counters" 
    FOR INSERT WITH CHECK (tenant_id = app_current_tenant());
