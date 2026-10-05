-- ═══════════════════════════════════════════════════════════════════
-- MIGRACIÓN: Aislamiento multi-tenant con Row-Level Security (RLS)
-- ═══════════════════════════════════════════════════════════════════
-- ¿QUÉ PROBLEMA RESUELVE?
-- Antes de esta migración, el aislamiento dependía de que cada query del
-- backend recordara filtrar por tenant_id. Un solo olvido = un restaurante
-- viendo las ventas de otro. Ahora la BASE DE DATOS lo garantiza.
--
-- LAS 3 PIEZAS:
--   1. Un rol de aplicación (app_user) SIN privilegios de superusuario.
--      Los superusuarios y los roles con BYPASSRLS ignoran el RLS siempre.
--   2. Una función que lee el tenant del request (lo pone PrismaService).
--   3. Políticas en cada tabla: "solo ves/escribes filas de TU tenant".
-- ═══════════════════════════════════════════════════════════════════


-- ─── 1. ROL DE APLICACIÓN ────────────────────────────────────────
-- Se crea NOLOGIN y sin contraseña: las credenciales NO viven en una
-- migración versionada en Git. El script `scripts/db-setup-app-role.ts`
-- le asigna LOGIN + contraseña en cada ambiente (dev, staging, prod).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

-- Principio de mínimo privilegio: solo leer/escribir datos.
-- No puede crear tablas, borrar tablas ni alterar el esquema.
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;

-- Tablas y secuencias que creen migraciones FUTURAS heredan los permisos.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_user;

-- La tabla de historial de migraciones es solo para el rol administrador.
REVOKE ALL ON TABLE "_prisma_migrations" FROM app_user;


-- ─── 2. FUNCIÓN DE CONTEXTO ──────────────────────────────────────
-- PrismaService ejecuta, dentro de cada transacción:
--   SELECT set_config('app.current_tenant_id', '<uuid>', true)
--
-- ¿Por qué NULLIF(..., '')?
-- Cuando una conexión del pool ya usó la variable en una transacción
-- anterior, al terminar NO vuelve a NULL sino a '' (texto vacío).
-- Convertir '' a uuid lanza un error. NULLIF lo transforma en NULL, y
-- `tenant_id = NULL` nunca es verdadero → sin contexto, cero filas.
-- Es "fallar cerrado": ante la duda, no mostrar nada.
CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS uuid
  LANGUAGE sql
  STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
$$;


-- ─── 3A. TABLAS CON tenant_id DIRECTO ────────────────────────────
-- ENABLE: activa el RLS en la tabla.
-- FORCE:  lo aplica incluso al DUEÑO de la tabla. En servicios como
--         AWS RDS el usuario maestro no es superusuario real pero sí es
--         dueño de las tablas; sin FORCE, se saltaría las políticas.
--
-- USING:      filtra lo que puedes LEER, ACTUALIZAR o BORRAR.
-- WITH CHECK: valida lo que puedes ESCRIBIR. Impide insertar una fila
--             con el tenant_id de otro restaurante.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'subscriptions', 'roles', 'personal', 'zonas', 'mesas', 'impresoras',
    'categorias', 'modificadores_grupo', 'productos', 'turnos', 'ordenes',
    'pagos', 'propinas', 'pool_propinas_turno', 'descuentos',
    'clientes_facturacion', 'insumos', 'movimientos_inventario', 'audit_log'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (tenant_id = app_current_tenant())
         WITH CHECK (tenant_id = app_current_tenant())',
      t
    );
  END LOOP;
END
$$;


-- ─── 3B. TABLAS HIJAS (sin tenant_id propio) ─────────────────────
-- Estas tablas heredan el tenant de su tabla padre.
-- El truco: la subconsulta EXISTS sobre la tabla padre TAMBIÉN pasa por
-- el RLS del padre. Si la orden pertenece a otro restaurante, para ti
-- "no existe", así que sus detalles tampoco son visibles.

-- Opciones de modificador → heredan de su grupo
ALTER TABLE modificadores_opcion ENABLE ROW LEVEL SECURITY;
ALTER TABLE modificadores_opcion FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON modificadores_opcion
  USING (EXISTS (SELECT 1 FROM modificadores_grupo g WHERE g.id = modificadores_opcion.grupo_id))
  WITH CHECK (EXISTS (SELECT 1 FROM modificadores_grupo g WHERE g.id = modificadores_opcion.grupo_id));

-- Producto ↔ Grupo de modificadores → AMBOS lados deben ser tuyos.
-- Sin la segunda condición, alguien podría ligar su producto al grupo
-- de modificadores de otro restaurante.
ALTER TABLE productos_modificadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE productos_modificadores FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON productos_modificadores
  USING (
    EXISTS (SELECT 1 FROM productos p WHERE p.id = productos_modificadores.producto_id)
    AND EXISTS (SELECT 1 FROM modificadores_grupo g WHERE g.id = productos_modificadores.grupo_id)
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM productos p WHERE p.id = productos_modificadores.producto_id)
    AND EXISTS (SELECT 1 FROM modificadores_grupo g WHERE g.id = productos_modificadores.grupo_id)
  );

-- Detalles de orden → heredan de su orden
ALTER TABLE detalles_orden ENABLE ROW LEVEL SECURITY;
ALTER TABLE detalles_orden FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON detalles_orden
  USING (EXISTS (SELECT 1 FROM ordenes o WHERE o.id = detalles_orden.orden_id))
  WITH CHECK (EXISTS (SELECT 1 FROM ordenes o WHERE o.id = detalles_orden.orden_id));

-- Reparto de propinas → hereda de la propina
ALTER TABLE propinas_distribucion ENABLE ROW LEVEL SECURITY;
ALTER TABLE propinas_distribucion FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON propinas_distribucion
  USING (EXISTS (SELECT 1 FROM propinas p WHERE p.id = propinas_distribucion.propina_id))
  WITH CHECK (EXISTS (SELECT 1 FROM propinas p WHERE p.id = propinas_distribucion.propina_id));

-- Recetas (Producto ↔ Insumo) → ambos lados deben ser tuyos
ALTER TABLE recetas ENABLE ROW LEVEL SECURITY;
ALTER TABLE recetas FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON recetas
  USING (
    EXISTS (SELECT 1 FROM productos p WHERE p.id = recetas.producto_id)
    AND EXISTS (SELECT 1 FROM insumos i WHERE i.id = recetas.insumo_id)
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM productos p WHERE p.id = recetas.producto_id)
    AND EXISTS (SELECT 1 FROM insumos i WHERE i.id = recetas.insumo_id)
  );


-- ─── 4. TABLA "tenants" (deliberadamente SIN RLS) ────────────────
-- El login necesita buscar el restaurante por slug ANTES de saber quién
-- eres, así que esta tabla no puede estar filtrada por tenant.
-- Riesgo aceptado: solo contiene nombre, slug y plan (sin datos operativos).
-- Pendiente (roadmap): exponerla mediante una función SECURITY DEFINER
-- que solo permita buscar por slug, y quitarle el SELECT general a app_user.
