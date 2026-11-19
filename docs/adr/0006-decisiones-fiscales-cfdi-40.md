# ADR-0006: Decisiones de Negocio y Diseño Técnico para Facturación CFDI 4.0

- **Estado:** Propuesto (Sujeto a validación de Contador Público en México — ver `docs/FISCAL-PREGUNTAS.md`)
- **Fecha:** 2026-11-19
- **Contexto:** Sprint 4 — Facturación Electrónica CFDI 4.0 para GastroManager MX.
- **Fuentes Oficiales Consultadas:**
  - SAT — Anexo 20 de la Resolución Miscelánea Fiscal (Estructura CFDI 4.0 y catálogos `c_FormaPago`, `c_MetodoPago`, `c_RegimenFiscal`, `c_UsoCFDI`, `c_ObjetoImp`, `c_Periodicidad`, `c_Meses`, `c_ClaveUnidad`, `c_ClaveProdServ`, `c_MotivoCancelacion`).
  - SAT — Guía de Llenado de los Comprobantes Fiscales Digitales por Internet versión 4.0 (CFDI individual y CFDI Global).
  - Art. 29-A del Código Fiscal de la Federación (CFF) y reglas de cancelación con/sin aceptación del receptor.
  - Ley Federal del Trabajo (Arts. 346 y 347) respecto a la naturaleza de las propinas.

---

## 1. Tratamiento de la Propina
- **Decisión:** Por defecto, la propina queda **fuera del CFDI 4.0** (no integra `SubTotal`, `Base` de IVA ni `Total` del comprobante fiscal).
- **Justificación:** En nuestro modelo de datos (`prisma/schema.prisma`), `Propina` ya reside en una tabla separada de `Orden.total`. Conforme a los Arts. 346–347 de la LFT y criterios del SAT, la propina voluntaria corresponde al trabajador y no es ingreso propio ni base gravable de IVA del restaurante.
- **Pregunta abierta al contador (`F-01`):** Si un restaurante cobra propina en el mismo voucher de tarjeta bancaria y el comensal exige que aparezca reflejada, ¿debe mantenerse fuera del CFDI, ir en addenda informativa o en concepto con `ObjetoImp="01"`?

## 2. Distribución del IVA por Concepto y Cuadre al Centavo con el Ticket
- **Problema técnico real detectado en Paso 0:** Nuestro motor compartido (`packages/shared-types/src/pricing.ts`) calcula `subtotal` e `impuestos` a **nivel de orden** cuando `ivaIncluido = true`:
  `subtotal = round2(total / (1 + tasa))` e `impuestos = total - subtotal`.
  Sin embargo, el Anexo 20 del CFDI 4.0 exige desglosar `ValorUnitario`, `Importe`, `Descuento` y `Traslados (Base, Importe)` **por cada `Concepto`**, y valida que:
  `Comprobante.SubTotal = SUM(Concepto.Importe)`, `Comprobante.Descuento = SUM(Concepto.Descuento)`, `TotalImpuestosTrasladados = SUM(Concepto.Traslados.Importe)` y `Comprobante.Total = SubTotal - Descuento + TotalImpuestosTrasladados`.
- **Decisión (Algoritmo Determinista de Reparto con Residuo Mayor):**
  1. Todos los cálculos usan `ExactDecimal` (escala `10^8`, `BigInt`, `ROUND_HALF_UP`).
  2. Cuando un concepto tiene precio con IVA incluido (`ivaIncluido = true`) y descuento a nivel orden:
     - Primero se prorratea el descuento total de la orden entre los conceptos proporcionalmente a su importe bruto usando el **Método del Residuo Mayor (Largest Remainder Method)** en centavos para que `SUM(descuentoBruto_i) === Orden.descuento` exactamente.
     - Para cada concepto gravado (`ObjetoImp = "02"`), se calcula su `importeSinIva_i` y `descuentoSinIva_i` en alta precisión (6 decimales en `ValorUnitario`, 2 decimales en `Importe` y `Descuento` según reglas de precisión del Anexo 20) y su base `base_i = importeSinIva_i - descuentoSinIva_i`, con `iva_i = base_i * tasa`.
     - Si por redondeo de múltiples renglones la suma `SUM(base_i + iva_i)` difiere en `±0.01` o `±0.02` del `Orden.total` cobrado en el ticket, el residuo de centavos se asigna deterministamente al renglón con mayor residuo fraccional (ajustando `Importe` / `Base` y `Traslado.Importe` manteniendo la validación del SAT de tolerancia de `Base * TasaOCuota`), garantizando **siempre `CFDI.Total === Orden.total` al centavo exacto**.
  3. Soporta tanto tasa general **`0.160000` (16%)** como estímulo fronterizo **`0.080000` (8%)** (configurable por `Tenant.ivaTasa` y validado contra código postal de expedición).

## 3. Forma de Pago (`FormaPago`) y Método de Pago (`MetodoPago`) en Pagos Mixtos
- **Decisión:**
  - `MetodoPago`: **`PUE`** (*Pago en una sola exhibición*), dado que en restaurantes POS todas las órdenes facturables se encuentran 100% liquidadas al momento de emitir el CFDI (`estatus = 'pagada'`).
  - Mapeo de `Pago.metodoPago` interno a catálogo SAT `c_FormaPago`:
    - `efectivo` -> `01` (Efectivo)
    - `transferencia` -> `03` (Transferencia electrónica de fondos)
    - `tarjeta_credito` -> `04` (Tarjeta de crédito)
    - `tarjeta_debito` -> `28` (Tarjeta de débito)
    - `vales` -> `08` (Vales de despensa)
  - **Pagos mixtos:** Siguiendo expresamente la Guía de Llenado del CFDI 4.0 del SAT, se agrupa el monto pagado por clave `c_FormaPago` y se selecciona la clave con la que se liquidó **el mayor monto**. En caso de empate exacto (ej. 50% efectivo y 50% tarjeta), se selecciona de forma determinista el medio electrónico antes que efectivo (`04` > `28` > `03` > `08` > `01`) para facilitar la deducibilidad del comensal, dejándolo documentado como pregunta **`F-02`** para validación del contador.

## 4. Serie y Folio Fiscal Separados del Folio Operativo de Orden
- **Decisión:** El folio de orden (`Orden.folio`, ej. `ORD-0001`) es puramente operativo y puede incluir órdenes canceladas o cortesías. El CFDI 4.0 utiliza una **`serie` configurable por emisor** (ej. `A` para individual, `G` para global) y un **contador atómico independiente** (`emisor_fiscal.siguiente_folio` / `siguiente_folio_global`) incrementado dentro de transacción SQL bajo `FOR UPDATE` por tenant.

## 5. IEPS y Objeto de Impuesto (`ObjetoImp`)
- **Decisión:**
  - Cada `Producto` almacena `claveProdServ` (8 dígitos SAT), `claveUnidad` (catálogo `c_ClaveUnidad`, ej. `H87`, `E48`, `ACT`), y `objetoImp` (`01`, `02` o `03`; valor por defecto sugerido `02`).
  - Si `Producto.iepsTasa > 0` y `objetoImp === '02'`, el constructor genera el traslado de IEPS (`Impuesto="003"`) adicional al IVA (`Impuesto="002"`) calculando IVA sobre base + IEPS conforme a la LIVA/LIEPS, pero **se marca como pregunta abierta `F-03`** para confirmar con el contador en qué productos de restaurante (bebidas alcohólicas, bebidas saborizadas, alimentos de alta densidad calórica) corresponde `03` (no obligado al desglose) vs. `02` con desglose expreso.

## 6. Factura Global, Autofactura y Plazos
- **Periodicidad de Factura Global:** Configurable por tenant entre `01` (Diario), `02` (Semanal), `03` (Quincenal) y `04` (Mensual) del catálogo `c_Periodicidad`. Utiliza los datos obligatorios de la Guía de Llenado del CFDI Global 4.0:
  - Receptor: RFC `XAXX010101000`, Nombre `PUBLICO EN GENERAL`, `DomicilioFiscalReceptor = LugarExpedicion` (CP del emisor), `RegimenFiscalReceptor = "616"`, `UsoCFDI = "S01"`.
  - Conceptos: uno por cada orden cobrada no facturada del periodo (`ClaveProdServ = "01010101"`, `ClaveUnidad = "ACT"`, `NoIdentificacion = Orden.folio`, `Descripcion = "Venta"`).
- **Política de autofactura frente a factura global:** Por defecto, un ticket solo puede autofacturarse individualmente **antes de quedar incluido en una factura global timbrada** y dentro del **plazo configurado por tenant (por defecto: hasta el último día calendario del mes de la venta)**. Si una orden ya fue incluida en un CFDI global timbrado, la autofactura pública responde con mensaje claro indicando que solicite apoyo administrativo (quien evaluará cancelación motivo `04` con su contador; pregunta **`F-04`** y **`F-05`**).

## 7. Consistencia al Cancelar un CFDI
- **Decisión:** Cancelar un CFDI (`motivo` `01`, `02`, `03` o `04`) **NUNCA cancela automáticamente la `Orden` ni los `Pago`s ni revierte el inventario ni altera el Corte Z ya cerrado**. El plano fiscal (comprobante ante el SAT) y el plano operativo/caja (consumo efectivamente servido y cobrado) son independientes:
  - Un CFDI cancelado con motivo `01` o `02` libera la orden para emitir un nuevo CFDI corregido (sin duplicar ingresos en caja).
  - Un CFDI cancelado con motivo `03` (*No se llevó a cabo la operación*) solo debe usarse si la orden también fue cancelada o reembolsada operativamente; el sistema exige confirmación explícita y deja registro en `audit_log`.
  - Si un CFDI excede el umbral de cancelación sin aceptación del SAT (verificado vía respuesta del PAC), pasa a estado `PENDIENTE_CANCELACION` hasta confirmación del receptor o vencimiento de plazo (`72 h` hábiles ante el SAT; confirmar regla vigente en pregunta **`F-06`**).
