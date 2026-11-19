-- Sprint 4 Paso 2: Catálogos SAT versionados, Emisor Fiscal con RLS, Datos Fiscales en Productos y Permisos RBAC
-- Justificación de tabla sin tenant_id: "sat_catalogos" almacena los catálogos normativos públicos del SAT (Anexo 20 CFDI 4.0),
-- compartidos en modo lectura por todos los restaurantes del SaaS.

CREATE TABLE IF NOT EXISTS "sat_catalogos" (
  "id" SERIAL NOT NULL,
  "catalogo" VARCHAR(40) NOT NULL,
  "clave" VARCHAR(20) NOT NULL,
  "descripcion" VARCHAR(255) NOT NULL,
  "extra_json" JSONB,
  "version" VARCHAR(30) NOT NULL DEFAULT 'SAT-CFDI40-2025.1',
  "vigente" BOOLEAN NOT NULL DEFAULT true,

  CONSTRAINT "sat_catalogos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "sat_catalogos_catalogo_clave_key"
  ON "sat_catalogos"("catalogo", "clave");

CREATE INDEX IF NOT EXISTS "sat_catalogos_catalogo_vigente_idx"
  ON "sat_catalogos"("catalogo", "vigente");

-- Catálogos oficiales SAT Anexo 20 CFDI 4.0
INSERT INTO "sat_catalogos" ("catalogo", "clave", "descripcion", "extra_json") VALUES
  -- c_RegimenFiscal
  ('c_RegimenFiscal', '601', 'General de Ley Personas Morales', '{"fisica": false, "moral": true}'::jsonb),
  ('c_RegimenFiscal', '603', 'Personas Morales con Fines no Lucrativos', '{"fisica": false, "moral": true}'::jsonb),
  ('c_RegimenFiscal', '605', 'Sueldos y Salarios e Ingresos Asimilados a Salarios', '{"fisica": true, "moral": false}'::jsonb),
  ('c_RegimenFiscal', '606', 'Arrendamiento', '{"fisica": true, "moral": false}'::jsonb),
  ('c_RegimenFiscal', '612', 'Personas Físicas con Actividades Empresariales y Profesionales', '{"fisica": true, "moral": false}'::jsonb),
  ('c_RegimenFiscal', '616', 'Sin obligaciones fiscales', '{"fisica": true, "moral": false}'::jsonb),
  ('c_RegimenFiscal', '621', 'Incorporación Fiscal', '{"fisica": true, "moral": false}'::jsonb),
  ('c_RegimenFiscal', '625', 'Régimen de las Actividades Empresariales con ingresos a través de Plataformas Tecnológicas', '{"fisica": true, "moral": false}'::jsonb),
  ('c_RegimenFiscal', '626', 'Régimen Simplificado de Confianza', '{"fisica": true, "moral": true}'::jsonb),
  -- c_UsoCFDI
  ('c_UsoCFDI', 'G01', 'Adquisición de mercancías', '{"fisica": true, "moral": true}'::jsonb),
  ('c_UsoCFDI', 'G02', 'Devoluciones, descuentos o bonificaciones', '{"fisica": true, "moral": true}'::jsonb),
  ('c_UsoCFDI', 'G03', 'Gastos en general', '{"fisica": true, "moral": true}'::jsonb),
  ('c_UsoCFDI', 'S01', 'Sin efectos fiscales', '{"fisica": true, "moral": true}'::jsonb),
  ('c_UsoCFDI', 'CP01', 'Pagos', '{"fisica": true, "moral": true}'::jsonb),
  -- c_FormaPago
  ('c_FormaPago', '01', 'Efectivo', '{"metodoInterno": "efectivo"}'::jsonb),
  ('c_FormaPago', '02', 'Cheque nominativo', NULL),
  ('c_FormaPago', '03', 'Transferencia electrónica de fondos', '{"metodoInterno": "transferencia"}'::jsonb),
  ('c_FormaPago', '04', 'Tarjeta de crédito', '{"metodoInterno": "tarjeta_credito"}'::jsonb),
  ('c_FormaPago', '08', 'Vales de despensa', '{"metodoInterno": "vales"}'::jsonb),
  ('c_FormaPago', '28', 'Tarjeta de débito', '{"metodoInterno": "tarjeta_debito"}'::jsonb),
  ('c_FormaPago', '99', 'Por definir', NULL),
  -- c_ClaveUnidad
  ('c_ClaveUnidad', 'E48', 'Unidad de servicio', NULL),
  ('c_ClaveUnidad', 'H87', 'Pieza', NULL),
  ('c_ClaveUnidad', 'ACT', 'Actividad', NULL),
  ('c_ClaveUnidad', 'KGM', 'Kilogramo', NULL),
  ('c_ClaveUnidad', 'LTR', 'Litro', NULL),
  ('c_ClaveUnidad', 'XPK', 'Paquete', NULL),
  -- c_ObjetoImp
  ('c_ObjetoImp', '01', 'No objeto de impuesto', NULL),
  ('c_ObjetoImp', '02', 'Sí objeto de impuesto', NULL),
  ('c_ObjetoImp', '03', 'Sí objeto del impuesto y no obligado al desglose', NULL),
  -- c_Periodicidad
  ('c_Periodicidad', '01', 'Diario', NULL),
  ('c_Periodicidad', '02', 'Semanal', NULL),
  ('c_Periodicidad', '03', 'Quincenal', NULL),
  ('c_Periodicidad', '04', 'Mensual', NULL),
  ('c_Periodicidad', '05', 'Bimestral', NULL),
  -- c_Meses
  ('c_Meses', '01', 'Enero', NULL),
  ('c_Meses', '02', 'Febrero', NULL),
  ('c_Meses', '03', 'Marzo', NULL),
  ('c_Meses', '04', 'Abril', NULL),
  ('c_Meses', '05', 'Mayo', NULL),
  ('c_Meses', '06', 'Junio', NULL),
  ('c_Meses', '07', 'Julio', NULL),
  ('c_Meses', '08', 'Agosto', NULL),
  ('c_Meses', '09', 'Septiembre', NULL),
  ('c_Meses', '10', 'Octubre', NULL),
  ('c_Meses', '11', 'Noviembre', NULL),
  ('c_Meses', '12', 'Diciembre', NULL),
  -- c_MotivoCancelacion
  ('c_MotivoCancelacion', '01', 'Comprobante emitido con errores con relación', '{"requiereFolioSustitucion": true}'::jsonb),
  ('c_MotivoCancelacion', '02', 'Comprobante emitido con errores sin relación', '{"requiereFolioSustitucion": false}'::jsonb),
  ('c_MotivoCancelacion', '03', 'No se llevó a cabo la operación', '{"requiereFolioSustitucion": false}'::jsonb),
  ('c_MotivoCancelacion', '04', 'Operación nominativa relacionada en una factura global', '{"requiereFolioSustitucion": false}'::jsonb),
  -- c_ClaveProdServ (claves frecuentes en restaurantes y factura global)
  ('c_ClaveProdServ', '01010101', 'No existe en el catálogo (uso exclusivo Factura Global)', NULL),
  ('c_ClaveProdServ', '90101500', 'Establecimientos para comer y beber', NULL),
  ('c_ClaveProdServ', '90101501', 'Restaurantes', NULL),
  ('c_ClaveProdServ', '90101503', 'Restaurantes de comida rápida', NULL),
  ('c_ClaveProdServ', '90101700', 'Servicios de cafetería', NULL),
  ('c_ClaveProdServ', '50202306', 'Refrescos', NULL),
  ('c_ClaveProdServ', '50202201', 'Cerveza', NULL),
  ('c_ClaveProdServ', '50202203', 'Vino', NULL),
  ('c_ClaveProdServ', '50202206', 'Licores', NULL)
ON CONFLICT ("catalogo", "clave") DO NOTHING;

-- Tabla de Emisor Fiscal por Tenant con RLS
CREATE TABLE IF NOT EXISTS "emisores_fiscales" (
  "id" SERIAL NOT NULL,
  "tenant_id" UUID NOT NULL,
  "rfc" VARCHAR(13) NOT NULL,
  "razon_social" VARCHAR(255) NOT NULL,
  "regimen_fiscal" VARCHAR(5) NOT NULL,
  "codigo_postal" VARCHAR(5) NOT NULL,
  "serie" VARCHAR(10) NOT NULL DEFAULT 'A',
  "siguiente_folio" INTEGER NOT NULL DEFAULT 1,
  "serie_global" VARCHAR(10) NOT NULL DEFAULT 'G',
  "siguiente_folio_global" INTEGER NOT NULL DEFAULT 1,
  "periodicidad_global" VARCHAR(2) NOT NULL DEFAULT '04',
  "plazo_autofactura_modo" VARCHAR(30) NOT NULL DEFAULT 'FIN_MES',
  "plazo_autofactura_dias" INTEGER,
  "clave_prod_serv_default" VARCHAR(8) NOT NULL DEFAULT '90101501',
  "clave_unidad_default" VARCHAR(5) NOT NULL DEFAULT 'E48',
  "objeto_imp_default" VARCHAR(2) NOT NULL DEFAULT '02',
  "csd_modo_custodia" VARCHAR(25) NOT NULL DEFAULT 'NO_CARGADO',
  "csd_no_certificado" VARCHAR(40),
  "csd_vigente_desde" TIMESTAMPTZ,
  "csd_vigente_hasta" TIMESTAMPTZ,
  "csd_pac_ref" VARCHAR(120),
  "csd_cer_cifrado" TEXT,
  "csd_key_cifrado" TEXT,
  "csd_password_cifrado" TEXT,
  "csd_key_version" VARCHAR(10),
  "activo" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "emisores_fiscales_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "emisores_fiscales_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "emisores_fiscales_tenant_id_key"
  ON "emisores_fiscales"("tenant_id");

ALTER TABLE "emisores_fiscales" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "emisores_fiscales" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_policy" ON "emisores_fiscales";
CREATE POLICY "tenant_isolation_policy" ON "emisores_fiscales"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Datos fiscales en productos + backfill para productos existentes
ALTER TABLE "productos"
  ADD COLUMN IF NOT EXISTS "clave_prod_serv" VARCHAR(8),
  ADD COLUMN IF NOT EXISTS "clave_unidad" VARCHAR(5),
  ADD COLUMN IF NOT EXISTS "objeto_imp" VARCHAR(2);

UPDATE "productos"
SET
  "clave_prod_serv" = COALESCE("clave_prod_serv", '90101501'),
  "clave_unidad" = COALESCE("clave_unidad", 'E48'),
  "objeto_imp" = COALESCE("objeto_imp", '02')
WHERE "clave_prod_serv" IS NULL OR "clave_unidad" IS NULL OR "objeto_imp" IS NULL;

-- Migración de nuevos permisos de facturación en roles del sistema existentes
UPDATE "roles"
SET "permisos" = (
  SELECT jsonb_agg(DISTINCT elem)
  FROM jsonb_array_elements_text("permisos"::jsonb || '["facturacion:ver","facturacion:emitir","facturacion:cancelar"]'::jsonb) AS elem
)
WHERE "nombre" = 'gerente' AND "es_sistema" = true;

UPDATE "roles"
SET "permisos" = (
  SELECT jsonb_agg(DISTINCT elem)
  FROM jsonb_array_elements_text("permisos"::jsonb || '["facturacion:ver","facturacion:emitir"]'::jsonb) AS elem
)
WHERE "nombre" IN ('cajero', 'mesero') AND "es_sistema" = true;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    GRANT SELECT ON TABLE "sat_catalogos" TO app_user;
    GRANT SELECT, INSERT, UPDATE ON TABLE "emisores_fiscales" TO app_user;
    GRANT USAGE, SELECT ON SEQUENCE "emisores_fiscales_id_seq" TO app_user;
  END IF;
END
$$;
