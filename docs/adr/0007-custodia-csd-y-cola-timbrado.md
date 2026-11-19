# ADR-0007: Custodia Segura de Certificados de Sello Digital (CSD), Cola Idempotente de Timbrado y Almacenamiento Inmutable

- **Estado:** Aceptado (Implementado con Puerto `FiscalProvider` + `FakeFiscalProvider`; adaptador HTTP de PAC real pendiente de selección por el dueño)
- **Fecha:** 2026-11-19
- **Contexto:** Sprint 4 — Seguridad de llaves criptográficas fiscales, resiliencia ante caídas/timeouts del PAC y conservación legal de XML/PDF.

---

## 1. Custodia de Certificados de Sello Digital (CSD)
El CSD de un restaurante consta de certificado público (`.cer`), llave privada (`.key`) y contraseña de llave privada. Su compromiso permitiría emitir o cancelar facturas a nombre del restaurante.

### Opciones Evaluadas
- **Opción A (Preferida en producción cuando el PAC lo soporta):** Delegar la custodia del CSD al PAC (ej. Facturama / Facturapi / SW Sapien), transmitiendo `.cer`, `.key` y contraseña una única vez sobre TLS al endpoint de enrolamiento del PAC y almacenando en GastroManager MX **únicamente metadatos no sensibles** (`noCertificado`, `vigenteDesde`, `vigenteHasta`, `pacCsdId`, `modoCustodia = 'PAC_DELEGADO'`).
- **Opción B (Respaldo seguro cuando el PAC exige sellado en cada petición o en modo local/sandbox):** Almacenar el paquete cifrado en base de datos usando cifrado autenticado **AES-256-GCM** con:
  - Llave maestra de 256 bits en variable de entorno externa a la base de datos (`FISCAL_CSD_MASTER_KEY`, 64 caracteres hexadecimales).
  - IV criptográfico aleatorio de 96 bits (`12 bytes`) por cada secreto y `authTag` de 128 bits (`16 bytes`).
  - `AAD` (Additional Authenticated Data) ligado a `tenantId` para impedir que un registro cifrado de Tenant A pueda descifrarse bajo el contexto de Tenant B incluso con acceso a disco.
  - Campo `csdKeyVersion` para soportar rotación de la llave maestra sin tiempo fuera de línea.

### Decisión
Implementamos **ambos modos sobre el mismo servicio `CsdVaultService`**, priorizando **`PAC_DELEGADO`** si el `FiscalProvider` activo reporta `supportsCsdCustody = true`, y usando **`AES_256_GCM_LOCAL`** como respaldo cifrado cuando el PAC no custodia CSD. En ambos modos:
1. Solo el rol `admin` con permiso `facturacion:configurar` puede cargar o reemplazar el CSD.
2. Toda carga/reemplazo queda auditada (`CARGAR_CSD`) sin registrar jamás el `.key` ni la contraseña.
3. `log-redactor.ts` se amplía para enmascarar claves `csdPassword`, `csdKey`, `csdCer`, `keyBase64`, `cerBase64` y `FISCAL_CSD_MASTER_KEY`.
4. Ninguna respuesta HTTP ni mensaje de error devuelve el `.key`, la contraseña ni el texto cifrado.

### Procedimiento de Rotación de `FISCAL_CSD_MASTER_KEY`
1. Configurar `FISCAL_CSD_MASTER_KEY_NEXT` y `FISCAL_CSD_KEY_VERSION` (`v2`).
2. Ejecutar script de re-cifrado en lote por tenant descifrando con llave previa y re-cifrando con `v2` bajo transacción.
3. Promover `FISCAL_CSD_MASTER_KEY_NEXT` a `FISCAL_CSD_MASTER_KEY` y retirar la llave anterior.

---

## 2. Cola de Timbrado Idempotente Respaldada en PostgreSQL
### Problema
Un timeout HTTP o error 5xx al llamar al PAC puede significar que el PAC **sí timbró** el comprobante pero la respuesta se perdió en red. Reintentar ciegamente generaría **doble timbrado** ante el SAT.

### Decisión
1. **Sin infraestructura adicional:** Se utiliza la misma base PostgreSQL 16 mediante tabla `cfdi_jobs` con RLS y bloqueo optimista **`SELECT ... FOR UPDATE SKIP LOCKED`** para reclamar trabajos pendientes de forma segura entre réplicas del API.
2. **Restricción única en BD (`cfdis`):** Índice único parcial en PostgreSQL:
   `CREATE UNIQUE INDEX cfdis_tenant_orden_activo_uniq ON cfdis(tenant_id, orden_id) WHERE tipo = 'INGRESO' AND estado IN ('PENDIENTE', 'TIMBRADO', 'PENDIENTE_CANCELACION') AND orden_id IS NOT NULL;`
   Esto garantiza a nivel de motor SQL que es imposible tener dos CFDI individuales activos para la misma orden, incluso bajo doble clic concurrente.
3. **Protocolo Anti-Doble Timbrado antes de Reintentar:**
   - Cada solicitud de timbrado lleva una `referenciaIdempotencia` determinista (`cfdi:<tenantId>:<cfdiId>`).
   - Cuando un intento anterior termina en estado incierto (`TIMEOUT` / error de red / `5xx`), **ANTES** de volver a invocar `timbrar()`, el trabajador invoca obligatoriamente `fiscalProvider.consultarPorReferencia(referenciaIdempotencia)`.
   - Si el PAC devuelve el CFDI ya timbrado, se persiste ese UUID/XML/PDF sin emitir un segundo timbrado.
4. **Backoff y Límite de Intentos:** Reintentos exponenciales (`30 s`, `2 min`, `10 min`, `30 min`, `2 h`, máximo `5` intentos); al agotar intentos, el CFDI queda en `ERROR` persistente y se registra alerta auditable para intervención manual (`reintentar`).

---

## 3. Almacenamiento Inmutable de XML y PDF y Conservación Legal
- **Decisión:** El XML timbrado, su `xmlSha256` (SHA-256 hexadecimal) y el PDF (o referencia a almacenamiento de objetos inmutable) se almacenan en `cfdis` con **`REVOKE DELETE ON TABLE cfdis FROM app_user`**.
- Ningún endpoint de la aplicación permite eliminar un CFDI, XML ni PDF, protegiendo la obligación legal de conservación documental (5 años Art. 30 CFF / 10 años Art. 38 Código de Comercio; confirmar plazo exacto en `docs/FISCAL-PREGUNTAS.md`).

---

## 4. Token HMAC y Función `SECURITY DEFINER` para Autofactura Pública
- El QR impreso en el ticket contiene `https://<dominio>/autofactura/<token>`, donde `<token>` es `<base64url(payload)>.<base64url(HMAC-SHA256)>` con payload mínimo `{ o: ordenId, t: tenantId, v: 1 }` firmado con `FISCAL_QR_HMAC_SECRET` (o derivado seguro de `JWT_SECRET` en desarrollo).
- Como el comensal no tiene sesión autenticada, el backend verifica primero la firma HMAC en tiempo constante (`crypto.timingSafeEqual`) y luego llama a la función mínima `app_resolve_ticket_for_autofactura(p_tenant_id uuid, p_orden_id bigint)` (`SECURITY DEFINER SET search_path = public`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO app_user`) que valida existencia y pertenencia sin enumerar folios ni exponer datos a otros tenants.
