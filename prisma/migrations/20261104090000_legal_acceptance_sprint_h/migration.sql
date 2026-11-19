-- Sprint H Paso 6: Catálogo Versionado de Documentos Legales y Bitácora Inmutable de Aceptaciones con RLS

CREATE TABLE IF NOT EXISTS "documentos_legales" (
  "id" SERIAL NOT NULL,
  "tipo" VARCHAR(20) NOT NULL,
  "version" VARCHAR(20) NOT NULL,
  "titulo" VARCHAR(150) NOT NULL,
  "resumen" TEXT NOT NULL,
  "vigente" BOOLEAN NOT NULL DEFAULT true,
  "fecha_publicacion" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "documentos_legales_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "documentos_legales_tipo_version_key"
  ON "documentos_legales"("tipo", "version");

CREATE INDEX IF NOT EXISTS "documentos_legales_tipo_vigente_idx"
  ON "documentos_legales"("tipo", "vigente");

INSERT INTO "documentos_legales" ("tipo", "version", "titulo", "resumen", "vigente")
VALUES
  (
    'TERMINOS',
    'v1.0',
    'Términos y Condiciones de Uso de GastroManager MX',
    'Regulan el uso del servicio SaaS, planes y periodos de prueba, operación offline en efectivo, responsabilidades fiscales del restaurante y límites de responsabilidad (borrador v1.0 sujeto a revisión legal).',
    true
  ),
  (
    'PRIVACIDAD',
    'v1.0',
    'Aviso de Privacidad Integral y Simplificado (LFPDPPP)',
    'Describe el tratamiento de datos personales bajo la LFPDPPP (DOF 20/03/2025), roles de Responsable y Encargado, transferencias a subencargados, derechos ARCO y notificación de vulneraciones.',
    true
  )
ON CONFLICT ("tipo", "version") DO NOTHING;

CREATE TABLE IF NOT EXISTS "aceptaciones_legales" (
  "id" BIGSERIAL NOT NULL,
  "tenant_id" UUID NOT NULL,
  "personal_id" INTEGER NOT NULL,
  "documento_id" INTEGER NOT NULL,
  "tipo" VARCHAR(20) NOT NULL,
  "version" VARCHAR(20) NOT NULL,
  "ip_address" VARCHAR(45),
  "user_agent" VARCHAR(255),
  "fecha_aceptacion" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "aceptaciones_legales_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "aceptaciones_legales_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "aceptaciones_legales_personal_id_fkey"
    FOREIGN KEY ("personal_id") REFERENCES "personal"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "aceptaciones_legales_documento_id_fkey"
    FOREIGN KEY ("documento_id") REFERENCES "documentos_legales"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "aceptaciones_legales_tenant_id_tipo_version_key"
  ON "aceptaciones_legales"("tenant_id", "tipo", "version");

CREATE INDEX IF NOT EXISTS "aceptaciones_legales_tenant_id_personal_id_idx"
  ON "aceptaciones_legales"("tenant_id", "personal_id");

ALTER TABLE "aceptaciones_legales" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "aceptaciones_legales" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_policy" ON "aceptaciones_legales";
CREATE POLICY "tenant_isolation_policy" ON "aceptaciones_legales"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "documentos_legales" TO app_user;
    GRANT USAGE, SELECT ON SEQUENCE "documentos_legales_id_seq" TO app_user;
    GRANT SELECT, INSERT ON TABLE "aceptaciones_legales" TO app_user;
    GRANT USAGE, SELECT ON SEQUENCE "aceptaciones_legales_id_seq" TO app_user;
    REVOKE UPDATE, DELETE ON TABLE "aceptaciones_legales" FROM app_user;
  END IF;
END
$$;
