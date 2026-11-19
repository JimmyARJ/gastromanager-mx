# Guía de Paso a Producción Fiscal (CFDI 4.0)

> **Prerrequisito obligatorio:** Antes de timbrar comprobantes con validez fiscal en producción, el **contador público del restaurante** debe revisar y firmar las respuestas a las preguntas abiertas en [FISCAL-PREGUNTAS.md](./FISCAL-PREGUNTAS.md) (`F-01` a `F-11`) y validar los ADRs [0006](./adr/0006-decisiones-fiscales-cfdi-40.md) y [0007](./adr/0007-custodia-csd-y-cola-timbrado.md).

---

## Lista de Verificación Previa al Arranque en Producción

### 1. Selección del PAC e Implementación del Adaptador Concreto
Actualmente el sistema opera con `FakeFiscalProvider` sobre el puerto `FiscalProvider` (`apps/api/src/modules/facturacion/providers/fiscal-provider.interface.ts`).

- [ ] Elegir el PAC autorizado por el SAT (ej. Facturama, SW Sapien, Finkok, Facturapi) y contratar cuenta de sandbox + producción.
- [ ] Implementar `<Pac>FiscalProvider implements FiscalProvider` mapeando:
  - `cargarCsd` (si el PAC soporta custodia delegada del CSD).
  - `timbrar(payload)` enviando `referenciaIdempotencia` como llave de idempotencia del PAC.
  - `consultarPorReferencia(referenciaIdempotencia)` para evitar doble timbrado tras timeouts.
  - `cancelar(req)` soportando los motivos SAT `01`–`04` y `folioSustitucion`.
  - `consultarEstatusSat(params)` contra el servicio de consulta de estatus del SAT vía PAC.
- [ ] Registrar el adaptador en `FacturacionModule` seleccionándolo vía variable de entorno `PAC_PROVIDER`.
- [ ] Ejecutar la suite de contrato contra el **sandbox real del PAC**:
  ```powershell
  $env:PAC_PROVIDER="<nombre-pac>"
  $env:PAC_SANDBOX_API_KEY="<clave-sandbox>"
  $env:PAC_SANDBOX_BASE_URL="<url-sandbox>"
  pnpm --filter @gastromanager/api test -- fiscal-provider.contract.spec.ts
  ```
  Verificar que todas las pruebas pasen (0 omitidas) y que el XML generado por sandbox valide contra los XSD del Anexo 20 CFDI 4.0.

---

### 2. Variables de Entorno de Producción (Nunca en el Repositorio)

Configurar exclusivamente en el gestor de secretos del entorno de despliegue (Cloud Run / Secret Manager / `.env` local excluido por `.gitignore`):

| Variable | Uso | Obligatoria en prod |
| :--- | :--- | :---: |
| `PAC_PROVIDER` | Identificador del adaptador PAC activo (`facturama`, `sw`, `finkok`, etc.) | Sí |
| `PAC_BASE_URL` | URL base del API de producción del PAC (HTTPS obligatorio) | Sí |
| `PAC_API_KEY` (o `PAC_USER` / `PAC_PASSWORD`) | Credenciales de autenticación ante el PAC | Sí |
| `FISCAL_CSD_MASTER_KEY` | Llave maestra hexadecimal de 32 bytes (64 hex chars) para cifrado `AES-256-GCM` si se usa custodia local de CSD | Sí (si aplica custodia local) |
| `FISCAL_CSD_KEY_VERSION` | Versión activa de llave maestra (ej. `v1`) para rotación controlada | Sí (si aplica custodia local) |
| `FISCAL_QR_HMAC_SECRET` | Secreto HMAC-SHA256 independiente de `JWT_SECRET` para firmar tokens de autofactura QR y enlaces de descarga XML/PDF | Sí |
| `APP_WEB_URL` | URL HTTPS pública del portal web para construir el enlace QR del ticket (ej. `https://app.mirestaurante.mx`) | Sí |
| `AUTOFACTURA_RATE_LIMIT_IP` | Límite de solicitudes por minuto por IP en portal público (default: `20`) | Opcional |
| `AUTOFACTURA_RATE_LIMIT_TOKEN` | Límite de solicitudes por minuto por token QR (default: `10`) | Opcional |

- [ ] Confirmar que `node scripts/scan-secrets.js` retorna `0` hallazgos antes de desplegar.
- [ ] Confirmar que `FISCAL_CSD_MASTER_KEY` y `FISCAL_QR_HMAC_SECRET` tienen respaldo cifrado fuera del servidor de aplicación.

---

### 3. Configuración Fiscal del Restaurante y Carga del CSD Real

Con un usuario con rol **`admin`** en `/facturacion` (pestaña *Asistente fiscal*):

- [ ] Capturar **RFC**, **Razón social exactamente como aparece en la Constancia de Situación Fiscal (CSF)** (en mayúsculas y sin el régimen societario *S.A. de C.V.*), **Régimen fiscal** (`c_RegimenFiscal`) y **Código postal de expedición** (5 dígitos).
- [ ] Configurar **serie individual** (ej. `GM`), **serie global** (ej. `GLB`), **periodicidad global** y **plazo límite de autofactura** según lo acordado con el contador (`F-04`, `F-08`).
- [ ] Cargar el **Certificado de Sello Digital (CSD)** real tramitado en el portal del SAT (archivos `.cer`, `.key` y contraseña; **no** usar e.firma/FIEL).
- [ ] Verificar que la respuesta de `/facturacion/emisor` muestre `csdCargado: true`, el `csdNoCertificado` esperado y fechas de vigencia (`csdVigenteDesde` / `csdVigenteHasta`), sin exponer contraseña ni llave privada.
- [ ] Asignar en lote (`PATCH /facturacion/productos/datos-fiscales/masivo` o desde el asistente) `claveProdServ`, `claveUnidad` y `objetoImp` a **todos** los productos activos del menú conforme al criterio del contador (`F-07`).

---

### 4. Prueba Controlada de 1 CFDI Real y Revisión Contable

Antes de abrir el QR público a los comensales:

- [ ] Emitir **1 orden de prueba** de monto mínimo (ej. \$10.00 MXN) y cerrarla/cobrarla.
- [ ] Timbrar el CFDI desde `/comandero` o escaneando el QR impreso en el ticket hacia un RFC controlado (del despacho contable o del propio socio).
- [ ] Descargar **XML y PDF** y verificar el UUID en el portal oficial del SAT (*Verificación de comprobantes fiscales digitales por internet*).
- [ ] Enviar el XML y PDF al contador para validar: RFC/nombre/régimen/CP, desglose de IVA al centavo, claves SAT, exclusión de propina y forma de pago.
- [ ] Cancelar ese CFDI de prueba con motivo **`02`** (*Comprobante emitido con errores sin relación*) desde `/facturacion` (`admin` o `gerente`).
- [ ] Confirmar estatus `Cancelado` vía `/facturacion/cfdis/:id/estatus-sat` y descargar el **ZIP mensual** (`CFDI-YYYY-MM.zip`) verificando que incluya `resumen-YYYY-MM.csv`, el XML, el PDF y el acuse de cancelación en `acuses/`.

---

### 5. Operación Continua y Plan de Contingencia si el PAC Está Caído

#### Si el PAC presenta lentitud o caída temporal
1. **La operación del salón y la caja no se detienen:** El cobro, cierre de órdenes e impresión de tickets siguen funcionando con normalidad. El ticket impreso conserva el código QR firmado de autofactura.
2. **Cola duradera con reintento seguro:** Todo intento de timbrado queda registrado en `cfdis` (`PENDIENTE` o `ERROR`) y en `cfdi_jobs` con backoff exponencial.
3. **Sin doble timbrado:** Antes de volver a invocar `timbrar()` tras un timeout incierto, `CfdiService` consulta `consultarPorReferencia(referenciaIdempotencia)` al PAC para recuperar el UUID si el timbrado sí alcanzó a completarse.
4. **Recuperación manual desde caja/administración:** Cuando el PAC se recupere, el cajero/gerente/admin puede presionar **Reintentar** en la tabla de CFDIs (`/facturacion`), lo cual ejecuta `POST /facturacion/cfdis/:id/reintentar` respetando la misma referencia de idempotencia.
5. **Comensales con QR:** Si un cliente intenta autofacturarse durante una caída del PAC, recibe un mensaje claro pidiendo reintentar más tarde con el mismo ticket dentro del plazo vigente.

#### Mantenimiento periódico recomendado
- **Vigencia del CSD:** Configurar alerta operativa 60 y 30 días antes de `csdVigenteHasta` para renovar el CSD en el SAT y reemplazarlo sin interrumpir el timbrado.
- **Actualización de catálogos SAT:** Al publicarse nuevas versiones de los catálogos del Anexo 20 por el SAT, crear una nueva migración SQL versionando `sat_catalogos` (nunca editar migraciones ya aplicadas).
- **Respaldo mensual contable:** Descargar el ZIP mensual al cierre de cada periodo (tras emitir la factura global del mes) y conservarlo conforme al Art. 30 del CFF y Art. 38 del Código de Comercio (`F-10`).
- **Rotación de secretos:** Si se rota `FISCAL_CSD_MASTER_KEY`, incrementar `FISCAL_CSD_KEY_VERSION` y re-cifrar/recargar el CSD; si se rota `FISCAL_QR_HMAC_SECRET`, considerar que los tickets impresos con el secreto anterior dejarán de validar en el portal público (planificar la rotación inmediatamente después del cierre mensual y emisión de factura global).
