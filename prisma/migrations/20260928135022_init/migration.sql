-- CreateTable
CREATE TABLE "tenants" (
    "id" UUID NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(50) NOT NULL,
    "plan" VARCHAR(20) NOT NULL DEFAULT 'trial',
    "config_propinas" JSONB NOT NULL DEFAULT '{"modo": "mesero_100"}',
    "config_fiscal" JSONB,
    "max_mesas" INTEGER NOT NULL DEFAULT 10,
    "max_personal" INTEGER NOT NULL DEFAULT 5,
    "timezone" VARCHAR(50) NOT NULL DEFAULT 'America/Mexico_City',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "trial_ends_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "plan" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "period_start" TIMESTAMPTZ NOT NULL,
    "period_end" TIMESTAMPTZ NOT NULL,
    "monthly_price" DECIMAL(10,2) NOT NULL,
    "payment_method" VARCHAR(50),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "permisos" JSONB NOT NULL DEFAULT '[]',
    "es_sistema" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "personal" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "nombre_completo" VARCHAR(100) NOT NULL,
    "username" VARCHAR(50) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "pin_acceso" VARCHAR(255),
    "rol_id" INTEGER NOT NULL,
    "avatar_url" VARCHAR(255),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "personal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "zonas" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "zonas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mesas" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "zona_id" INTEGER,
    "numero_mesa" VARCHAR(10) NOT NULL,
    "capacidad" INTEGER NOT NULL DEFAULT 4,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'disponible',
    "pos_x" INTEGER,
    "pos_y" INTEGER,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "mesas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "impresoras" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "ip_address" VARCHAR(45),
    "puerto" INTEGER,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "impresoras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categorias" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "color" VARCHAR(7),
    "icono" VARCHAR(50),
    "impresora_id" INTEGER,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "categorias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modificadores_grupo" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "seleccion_min" INTEGER NOT NULL DEFAULT 0,
    "seleccion_max" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "modificadores_grupo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modificadores_opcion" (
    "id" SERIAL NOT NULL,
    "grupo_id" INTEGER NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "precio_extra" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "modificadores_opcion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "productos" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "descripcion" TEXT,
    "precio" DECIMAL(10,2) NOT NULL,
    "categoria_id" INTEGER NOT NULL,
    "imagen_url" VARCHAR(255),
    "es_inventariable" BOOLEAN NOT NULL DEFAULT false,
    "iva_incluido" BOOLEAN NOT NULL DEFAULT true,
    "ieps_tasa" DECIMAL(5,4) NOT NULL DEFAULT 0,
    "tiempo_prep_min" INTEGER,
    "disponible" BOOLEAN NOT NULL DEFAULT true,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "productos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "productos_modificadores" (
    "producto_id" INTEGER NOT NULL,
    "grupo_id" INTEGER NOT NULL,

    CONSTRAINT "productos_modificadores_pkey" PRIMARY KEY ("producto_id","grupo_id")
);

-- CreateTable
CREATE TABLE "turnos" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "personal_id" INTEGER NOT NULL,
    "monto_apertura" DECIMAL(10,2) NOT NULL,
    "monto_cierre" DECIMAL(10,2),
    "fecha_apertura" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fecha_cierre" TIMESTAMPTZ,
    "status" VARCHAR(20) NOT NULL DEFAULT 'abierto',
    "notas_cierre" TEXT,

    CONSTRAINT "turnos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ordenes" (
    "id" BIGSERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "folio" VARCHAR(20) NOT NULL,
    "mesa_id" INTEGER,
    "mesero_id" INTEGER NOT NULL,
    "turno_id" INTEGER,
    "num_comensales" INTEGER NOT NULL DEFAULT 1,
    "tipo" VARCHAR(20) NOT NULL DEFAULT 'dine_in',
    "estatus" VARCHAR(20) NOT NULL DEFAULT 'abierta',
    "subtotal" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "descuento" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "impuestos" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "notas" TEXT,
    "fecha_apertura" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fecha_cierre" TIMESTAMPTZ,
    "cancelada_por" INTEGER,
    "motivo_cancelacion" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ordenes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalles_orden" (
    "id" BIGSERIAL NOT NULL,
    "orden_id" BIGINT NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL DEFAULT 1,
    "precio_unitario" DECIMAL(10,2) NOT NULL,
    "modificadores" JSONB NOT NULL DEFAULT '[]',
    "notas" VARCHAR(255),
    "estado" VARCHAR(20) NOT NULL DEFAULT 'pendiente',
    "comensal_num" INTEGER NOT NULL DEFAULT 1,
    "enviado_a_cocina" BOOLEAN NOT NULL DEFAULT false,
    "hora_enviado" TIMESTAMPTZ,
    "hora_listo" TIMESTAMPTZ,
    "cancelado_por" INTEGER,
    "motivo_cancel" VARCHAR(255),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "detalles_orden_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pagos" (
    "id" BIGSERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "orden_id" BIGINT NOT NULL,
    "metodo_pago" VARCHAR(50) NOT NULL,
    "monto" DECIMAL(10,2) NOT NULL,
    "referencia" VARCHAR(100),
    "turno_id" INTEGER,
    "created_by" INTEGER,
    "fecha_pago" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pagos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "propinas" (
    "id" BIGSERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "orden_id" BIGINT NOT NULL,
    "pago_id" BIGINT,
    "monto_total" DECIMAL(10,2) NOT NULL,
    "modo_calculo" VARCHAR(30) NOT NULL,
    "config_snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "propinas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "propinas_distribucion" (
    "id" BIGSERIAL NOT NULL,
    "propina_id" BIGINT NOT NULL,
    "beneficiario_id" INTEGER,
    "tipo" VARCHAR(20) NOT NULL,
    "monto" DECIMAL(10,2) NOT NULL,
    "porcentaje" DECIMAL(5,2) NOT NULL,

    CONSTRAINT "propinas_distribucion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pool_propinas_turno" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "turno_id" INTEGER NOT NULL,
    "personal_id" INTEGER NOT NULL,
    "horas_trabajadas" DECIMAL(4,2),

    CONSTRAINT "pool_propinas_turno_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "descuentos" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "orden_id" BIGINT,
    "detalle_id" BIGINT,
    "tipo" VARCHAR(20) NOT NULL,
    "valor" DECIMAL(10,2) NOT NULL,
    "motivo" VARCHAR(255),
    "autorizado_por" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "descuentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clientes_facturacion" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "rfc" VARCHAR(13) NOT NULL,
    "razon_social" VARCHAR(255) NOT NULL,
    "regimen_fiscal" VARCHAR(5) NOT NULL,
    "uso_cfdi" VARCHAR(5) NOT NULL DEFAULT 'G03',
    "codigo_postal" VARCHAR(5) NOT NULL,
    "correo" VARCHAR(150) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clientes_facturacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insumos" (
    "id" SERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "stock_actual" DECIMAL(10,3) NOT NULL DEFAULT 0,
    "unidad_medida" VARCHAR(20) NOT NULL,
    "stock_minimo" DECIMAL(10,3) NOT NULL DEFAULT 0,
    "costo_unitario" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "deleted_at" TIMESTAMPTZ,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "insumos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recetas" (
    "producto_id" INTEGER NOT NULL,
    "insumo_id" INTEGER NOT NULL,
    "cantidad_requerida" DECIMAL(10,3) NOT NULL,

    CONSTRAINT "recetas_pkey" PRIMARY KEY ("producto_id","insumo_id")
);

-- CreateTable
CREATE TABLE "movimientos_inventario" (
    "id" BIGSERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "insumo_id" INTEGER NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "cantidad" DECIMAL(10,3) NOT NULL,
    "referencia" VARCHAR(100),
    "personal_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" BIGSERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "tabla" VARCHAR(50) NOT NULL,
    "registro_id" VARCHAR(50) NOT NULL,
    "accion" VARCHAR(20) NOT NULL,
    "datos_previos" JSONB,
    "datos_nuevos" JSONB,
    "personal_id" INTEGER,
    "ip_address" VARCHAR(45),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- CreateIndex
CREATE INDEX "subscriptions_tenant_id_idx" ON "subscriptions"("tenant_id");

-- CreateIndex
CREATE INDEX "roles_tenant_id_idx" ON "roles"("tenant_id");

-- CreateIndex
CREATE INDEX "personal_tenant_id_activo_idx" ON "personal"("tenant_id", "activo");

-- CreateIndex
CREATE UNIQUE INDEX "personal_tenant_id_username_key" ON "personal"("tenant_id", "username");

-- CreateIndex
CREATE INDEX "zonas_tenant_id_idx" ON "zonas"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "mesas_tenant_id_numero_mesa_key" ON "mesas"("tenant_id", "numero_mesa");

-- CreateIndex
CREATE INDEX "impresoras_tenant_id_idx" ON "impresoras"("tenant_id");

-- CreateIndex
CREATE INDEX "categorias_tenant_id_idx" ON "categorias"("tenant_id");

-- CreateIndex
CREATE INDEX "modificadores_grupo_tenant_id_idx" ON "modificadores_grupo"("tenant_id");

-- CreateIndex
CREATE INDEX "modificadores_opcion_grupo_id_idx" ON "modificadores_opcion"("grupo_id");

-- CreateIndex
CREATE INDEX "productos_tenant_id_idx" ON "productos"("tenant_id");

-- CreateIndex
CREATE INDEX "productos_categoria_id_disponible_idx" ON "productos"("categoria_id", "disponible");

-- CreateIndex
CREATE INDEX "turnos_tenant_id_idx" ON "turnos"("tenant_id");

-- CreateIndex
CREATE INDEX "ordenes_tenant_id_estatus_fecha_apertura_idx" ON "ordenes"("tenant_id", "estatus", "fecha_apertura" DESC);

-- CreateIndex
CREATE INDEX "ordenes_mesa_id_estatus_idx" ON "ordenes"("mesa_id", "estatus");

-- CreateIndex
CREATE INDEX "detalles_orden_orden_id_idx" ON "detalles_orden"("orden_id");

-- CreateIndex
CREATE INDEX "detalles_orden_estado_idx" ON "detalles_orden"("estado");

-- CreateIndex
CREATE INDEX "pagos_orden_id_idx" ON "pagos"("orden_id");

-- CreateIndex
CREATE INDEX "propinas_orden_id_idx" ON "propinas"("orden_id");

-- CreateIndex
CREATE INDEX "propinas_distribucion_propina_id_idx" ON "propinas_distribucion"("propina_id");

-- CreateIndex
CREATE UNIQUE INDEX "pool_propinas_turno_turno_id_personal_id_key" ON "pool_propinas_turno"("turno_id", "personal_id");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_facturacion_tenant_id_rfc_key" ON "clientes_facturacion"("tenant_id", "rfc");

-- CreateIndex
CREATE INDEX "insumos_tenant_id_idx" ON "insumos"("tenant_id");

-- CreateIndex
CREATE INDEX "movimientos_inventario_tenant_id_insumo_id_idx" ON "movimientos_inventario"("tenant_id", "insumo_id");

-- CreateIndex
CREATE INDEX "audit_log_tenant_id_tabla_created_at_idx" ON "audit_log"("tenant_id", "tabla", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personal" ADD CONSTRAINT "personal_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personal" ADD CONSTRAINT "personal_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "zonas" ADD CONSTRAINT "zonas_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mesas" ADD CONSTRAINT "mesas_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mesas" ADD CONSTRAINT "mesas_zona_id_fkey" FOREIGN KEY ("zona_id") REFERENCES "zonas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impresoras" ADD CONSTRAINT "impresoras_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categorias" ADD CONSTRAINT "categorias_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categorias" ADD CONSTRAINT "categorias_impresora_id_fkey" FOREIGN KEY ("impresora_id") REFERENCES "impresoras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modificadores_grupo" ADD CONSTRAINT "modificadores_grupo_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modificadores_opcion" ADD CONSTRAINT "modificadores_opcion_grupo_id_fkey" FOREIGN KEY ("grupo_id") REFERENCES "modificadores_grupo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "categorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos_modificadores" ADD CONSTRAINT "productos_modificadores_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos_modificadores" ADD CONSTRAINT "productos_modificadores_grupo_id_fkey" FOREIGN KEY ("grupo_id") REFERENCES "modificadores_grupo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "turnos" ADD CONSTRAINT "turnos_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "turnos" ADD CONSTRAINT "turnos_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "personal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordenes" ADD CONSTRAINT "ordenes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordenes" ADD CONSTRAINT "ordenes_mesa_id_fkey" FOREIGN KEY ("mesa_id") REFERENCES "mesas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordenes" ADD CONSTRAINT "ordenes_mesero_id_fkey" FOREIGN KEY ("mesero_id") REFERENCES "personal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordenes" ADD CONSTRAINT "ordenes_cancelada_por_fkey" FOREIGN KEY ("cancelada_por") REFERENCES "personal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordenes" ADD CONSTRAINT "ordenes_turno_id_fkey" FOREIGN KEY ("turno_id") REFERENCES "turnos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_orden" ADD CONSTRAINT "detalles_orden_orden_id_fkey" FOREIGN KEY ("orden_id") REFERENCES "ordenes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_orden" ADD CONSTRAINT "detalles_orden_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_orden" ADD CONSTRAINT "detalles_orden_cancelado_por_fkey" FOREIGN KEY ("cancelado_por") REFERENCES "personal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_orden_id_fkey" FOREIGN KEY ("orden_id") REFERENCES "ordenes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_turno_id_fkey" FOREIGN KEY ("turno_id") REFERENCES "turnos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "personal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "propinas" ADD CONSTRAINT "propinas_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "propinas" ADD CONSTRAINT "propinas_orden_id_fkey" FOREIGN KEY ("orden_id") REFERENCES "ordenes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "propinas" ADD CONSTRAINT "propinas_pago_id_fkey" FOREIGN KEY ("pago_id") REFERENCES "pagos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "propinas_distribucion" ADD CONSTRAINT "propinas_distribucion_propina_id_fkey" FOREIGN KEY ("propina_id") REFERENCES "propinas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "propinas_distribucion" ADD CONSTRAINT "propinas_distribucion_beneficiario_id_fkey" FOREIGN KEY ("beneficiario_id") REFERENCES "personal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pool_propinas_turno" ADD CONSTRAINT "pool_propinas_turno_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pool_propinas_turno" ADD CONSTRAINT "pool_propinas_turno_turno_id_fkey" FOREIGN KEY ("turno_id") REFERENCES "turnos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pool_propinas_turno" ADD CONSTRAINT "pool_propinas_turno_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "personal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "descuentos" ADD CONSTRAINT "descuentos_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "descuentos" ADD CONSTRAINT "descuentos_orden_id_fkey" FOREIGN KEY ("orden_id") REFERENCES "ordenes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "descuentos" ADD CONSTRAINT "descuentos_detalle_id_fkey" FOREIGN KEY ("detalle_id") REFERENCES "detalles_orden"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "descuentos" ADD CONSTRAINT "descuentos_autorizado_por_fkey" FOREIGN KEY ("autorizado_por") REFERENCES "personal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes_facturacion" ADD CONSTRAINT "clientes_facturacion_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insumos" ADD CONSTRAINT "insumos_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recetas" ADD CONSTRAINT "recetas_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recetas" ADD CONSTRAINT "recetas_insumo_id_fkey" FOREIGN KEY ("insumo_id") REFERENCES "insumos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_insumo_id_fkey" FOREIGN KEY ("insumo_id") REFERENCES "insumos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "personal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
