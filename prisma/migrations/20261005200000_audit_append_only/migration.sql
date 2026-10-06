-- Revocar explícitamente permisos de modificación y eliminación sobre audit_log
-- Garantiza que la bitácora sea estrictamente 'append-only'
REVOKE UPDATE, DELETE ON "audit_log" FROM app_user;
