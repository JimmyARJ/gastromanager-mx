-- 1. Columnas faltantes de KDS en detalles_orden
ALTER TABLE "detalles_orden"
  ADD COLUMN IF NOT EXISTS "hora_inicio" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "tiempo_preparacion" INTEGER,
  ADD COLUMN IF NOT EXISTS "ronda" INTEGER NOT NULL DEFAULT 0;

-- 2. Alcance por tenant para idempotency_key en pagos
DROP INDEX IF EXISTS "pagos_idempotency_key_key";
CREATE UNIQUE INDEX IF NOT EXISTS "pagos_tenant_id_idempotency_key_key" ON "pagos"("tenant_id", "idempotency_key");

-- 3. Unificar políticas RLS de Sprint 1 para usar app_current_tenant() (con NULLIF seguro)
DROP POLICY IF EXISTS "tenant_isolation_refresh_tokens" ON "refresh_tokens";
CREATE POLICY "tenant_isolation_refresh_tokens" ON "refresh_tokens"
  USING ("tenant_id" = app_current_tenant())
  WITH CHECK ("tenant_id" = app_current_tenant());

DROP POLICY IF EXISTS "tenant_isolation_caja" ON "caja_movimientos";
CREATE POLICY "tenant_isolation_caja" ON "caja_movimientos"
  USING ("tenant_id" = app_current_tenant())
  WITH CHECK ("tenant_id" = app_current_tenant());

-- 4. Garantizar privilegios de app_user sobre tablas y secuencias nuevas
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "folio_counters", "refresh_tokens", "caja_movimientos" TO app_user;
GRANT USAGE, SELECT ON SEQUENCE "caja_movimientos_id_seq" TO app_user;

-- 5. Inmutabilidad del Corte Z: un turno cerrado no puede modificarse ni eliminarse
CREATE OR REPLACE FUNCTION prevent_closed_turno_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'cerrado' THEN
    RAISE EXCEPTION 'TURNO_CERRADO_INMUTABLE: Un turno cerrado no puede modificarse ni eliminarse.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_turnos_immutable_when_closed ON "turnos";
CREATE TRIGGER trg_turnos_immutable_when_closed
  BEFORE UPDATE OR DELETE ON "turnos"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_closed_turno_mutation();

