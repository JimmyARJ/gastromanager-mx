-- Sprint 2 Paso 5 y 6: Inventario, Proveedores, Compras, Recetas con RLS y Kardex Append-Only

-- 1. Evolución de tabla insumos (precisión Decimal(12,4), costo_promedio, activo, unicidad por tenant+nombre)
ALTER TABLE "insumos"
  ALTER COLUMN "stock_actual" TYPE DECIMAL(12,4) USING "stock_actual"::DECIMAL(12,4),
  ALTER COLUMN "stock_minimo" TYPE DECIMAL(12,4) USING "stock_minimo"::DECIMAL(12,4),
  ALTER COLUMN "costo_unitario" TYPE DECIMAL(12,4) USING "costo_unitario"::DECIMAL(12,4),
  ADD COLUMN IF NOT EXISTS "costo_promedio" DECIMAL(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "activo" BOOLEAN NOT NULL DEFAULT true;

UPDATE "insumos" SET "costo_promedio" = "costo_unitario" WHERE "costo_promedio" = 0 AND "costo_unitario" > 0;

CREATE UNIQUE INDEX IF NOT EXISTS "insumos_tenant_id_nombre_key" ON "insumos"("tenant_id", "nombre");

-- 2. Evolución de tabla recetas (agregar tenant_id con RLS, merma_esperada_pct y precisión Decimal(12,4))
ALTER TABLE "recetas"
  ADD COLUMN IF NOT EXISTS "tenant_id" UUID,
  ADD COLUMN IF NOT EXISTS "merma_esperada_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ALTER COLUMN "cantidad_requerida" TYPE DECIMAL(12,4) USING "cantidad_requerida"::DECIMAL(12,4);

UPDATE "recetas" r
SET "tenant_id" = p."tenant_id"
FROM "productos" p
WHERE r."producto_id" = p."id" AND r."tenant_id" IS NULL;

ALTER TABLE "recetas"
  ALTER COLUMN "tenant_id" SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recetas_tenant_id_fkey'
  ) THEN
    ALTER TABLE "recetas"
      ADD CONSTRAINT "recetas_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "recetas_tenant_id_producto_id_idx" ON "recetas"("tenant_id", "producto_id");

ALTER TABLE "recetas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recetas" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_recetas" ON "recetas";
CREATE POLICY "tenant_isolation_recetas" ON "recetas"
  AS PERMISSIVE FOR ALL TO public
  USING ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON "recetas" TO app_user;

-- 3. Evolución de movimientos_inventario (append-only, stock_resultante, costo_unitario, motivo, referencia_tipo, referencia_id)
ALTER TABLE "movimientos_inventario"
  ALTER COLUMN "tipo" TYPE VARCHAR(30),
  ALTER COLUMN "cantidad" TYPE DECIMAL(12,4) USING "cantidad"::DECIMAL(12,4),
  ADD COLUMN IF NOT EXISTS "stock_resultante" DECIMAL(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "costo_unitario" DECIMAL(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "motivo" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "referencia_tipo" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "referencia_id" VARCHAR(100);

DROP INDEX IF EXISTS "movimientos_inventario_tenant_id_insumo_id_idx";
CREATE INDEX IF NOT EXISTS "movimientos_inventario_tenant_id_insumo_id_created_at_idx"
  ON "movimientos_inventario"("tenant_id", "insumo_id", "created_at" DESC);

REVOKE UPDATE, DELETE ON "movimientos_inventario" FROM app_user;
GRANT SELECT, INSERT ON "movimientos_inventario" TO app_user;

-- 4. Tabla proveedores con RLS
CREATE TABLE IF NOT EXISTS "proveedores" (
  "id" SERIAL NOT NULL,
  "tenant_id" UUID NOT NULL,
  "nombre" VARCHAR(120) NOT NULL,
  "rfc" VARCHAR(13),
  "contacto" VARCHAR(100),
  "telefono" VARCHAR(30),
  "email" VARCHAR(150),
  "activo" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "proveedores_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "proveedores_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "proveedores_tenant_id_nombre_key" ON "proveedores"("tenant_id", "nombre");
CREATE INDEX IF NOT EXISTS "proveedores_tenant_id_idx" ON "proveedores"("tenant_id");

ALTER TABLE "proveedores" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "proveedores" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_proveedores" ON "proveedores";
CREATE POLICY "tenant_isolation_proveedores" ON "proveedores"
  AS PERMISSIVE FOR ALL TO public
  USING ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON "proveedores" TO app_user;
GRANT USAGE, SELECT ON SEQUENCE "proveedores_id_seq" TO app_user;

-- 5. Tabla compras con RLS
CREATE TABLE IF NOT EXISTS "compras" (
  "id" SERIAL NOT NULL,
  "tenant_id" UUID NOT NULL,
  "proveedor_id" INTEGER,
  "folio_factura" VARCHAR(80),
  "fecha_compra" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "notas" VARCHAR(255),
  "personal_id" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "compras_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "compras_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "compras_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "compras_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "personal"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "compras_tenant_id_fecha_compra_idx" ON "compras"("tenant_id", "fecha_compra" DESC);

ALTER TABLE "compras" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "compras" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_compras" ON "compras";
CREATE POLICY "tenant_isolation_compras" ON "compras"
  AS PERMISSIVE FOR ALL TO public
  USING ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON "compras" TO app_user;
GRANT USAGE, SELECT ON SEQUENCE "compras_id_seq" TO app_user;

-- 6. Tabla compras_detalle con RLS
CREATE TABLE IF NOT EXISTS "compras_detalle" (
  "id" SERIAL NOT NULL,
  "tenant_id" UUID NOT NULL,
  "compra_id" INTEGER NOT NULL,
  "insumo_id" INTEGER NOT NULL,
  "cantidad" DECIMAL(12,4) NOT NULL,
  "costo_unitario" DECIMAL(12,4) NOT NULL,
  "subtotal" DECIMAL(12,2) NOT NULL,
  CONSTRAINT "compras_detalle_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "compras_detalle_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "compras_detalle_compra_id_fkey" FOREIGN KEY ("compra_id") REFERENCES "compras"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "compras_detalle_insumo_id_fkey" FOREIGN KEY ("insumo_id") REFERENCES "insumos"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "compras_detalle_tenant_id_compra_id_idx" ON "compras_detalle"("tenant_id", "compra_id");

ALTER TABLE "compras_detalle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "compras_detalle" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_compras_detalle" ON "compras_detalle";
CREATE POLICY "tenant_isolation_compras_detalle" ON "compras_detalle"
  AS PERMISSIVE FOR ALL TO public
  USING ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON "compras_detalle" TO app_user;
GRANT USAGE, SELECT ON SEQUENCE "compras_detalle_id_seq" TO app_user;

-- 7. Actualizar permisos de roles del sistema existentes (gerente y cocinero) para inventario, compras y recetas
UPDATE "roles"
SET "permisos" = (
  SELECT jsonb_agg(DISTINCT elem)
  FROM jsonb_array_elements_text(
    "permisos" || '["inventario:ver","inventario:editar","inventario:ajustar","inventario:merma","compras:registrar","recetas:editar"]'::jsonb
  ) AS elem
)
WHERE "nombre" = 'gerente' AND "es_sistema" = true;

UPDATE "roles"
SET "permisos" = (
  SELECT jsonb_agg(DISTINCT elem)
  FROM jsonb_array_elements_text(
    "permisos" || '["inventario:ver","inventario:merma"]'::jsonb
  ) AS elem
)
WHERE "nombre" = 'cocinero' AND "es_sistema" = true;
