-- CreateTable
CREATE TABLE "caja_movimientos" (
    "id" BIGSERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "turno_id" INTEGER NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "monto" DECIMAL(10,2) NOT NULL,
    "motivo" VARCHAR(255) NOT NULL,
    "personal_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "caja_movimientos_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "turnos" ADD COLUMN "efectivo_esperado" DECIMAL(10,2),
ADD COLUMN "efectivo_fisico" DECIMAL(10,2),
ADD COLUMN "diferencia" DECIMAL(10,2),
ADD COLUMN "desglose_z" JSONB;

-- CreateIndex
CREATE INDEX "caja_movimientos_tenant_id_turno_id_idx" ON "caja_movimientos"("tenant_id", "turno_id");

-- AddForeignKey
ALTER TABLE "caja_movimientos" ADD CONSTRAINT "caja_movimientos_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "caja_movimientos" ADD CONSTRAINT "caja_movimientos_turno_id_fkey" FOREIGN KEY ("turno_id") REFERENCES "turnos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "caja_movimientos" ADD CONSTRAINT "caja_movimientos_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "personal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RLS
ALTER TABLE "caja_movimientos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "caja_movimientos" FORCE ROW LEVEL SECURITY;

CREATE POLICY "tenant_isolation_caja" ON "caja_movimientos"
    AS PERMISSIVE FOR ALL TO public
    USING ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid)
    WITH CHECK ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid);
