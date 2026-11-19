# Preguntas Fiscales Abiertas para el Contador Público (`FISCAL-PREGUNTAS.md`)

**Contador responsable de validación:** `[COMPLETAR: Nombre completo, cédula y correo/teléfono de contacto]`
**PAC elegido para producción/sandbox:** `[COMPLETAR: Facturama | SW Sapien | Finkok | Facturapi | otro]`
**Fecha de elaboración:** 2026-11-19

> **Nota importante:** Este proyecto implementa reglas técnicas de CFDI 4.0 basadas en el Anexo 20 y guías de llenado del SAT, pero **el equipo de ingeniería no presta asesoría fiscal**. Cada decisión marcada abajo utiliza un valor por defecto conservador/seguro y **debe ser confirmada o ajustada por el contador antes de emitir CFDI reales en producción**.

---

## 1. Preguntas de Operación Diaria y Cálculo de Impuestos

| ID | Tema | Comportamiento Actual por Defecto en GastroManager MX | Pregunta Específica para el Contador |
| :---: | :--- | :--- | :--- |
| **F-01** | **Propinas en el CFDI** | Quedan **fuera del CFDI** (no se suman a `SubTotal`, base de IVA ni `Total`). | Cuando un cliente paga consumo + propina en el mismo cargo con tarjeta y pide factura, ¿debemos mantenerla fuera del CFDI, colocarla en una addenda informativa o agregar un concepto con `ObjetoImp="01"`? |
| **F-02** | **Pagos mixtos con empate exacto** | Regla SAT: se usa `FormaPago` del medio de **mayor monto**. En empate exacto (ej. \$500 efectivo + \$500 tarjeta), se prioriza el medio electrónico (`04` > `28` > `03` > `08` > `01`). | ¿Es correcto priorizar el medio electrónico en caso de empate exacto para no perjudicar la deducibilidad del cliente, o sugiere otro criterio? |
| **F-03** | **IEPS en bebidas alcohólicas, refrescos y alimentos** | Se permite `iepsTasa` por producto y `objetoImp` (`01`, `02`, `03`), con valor por defecto `02`. | Para un restaurante en México que vende refrescos, cerveza, vinos/licores o postres con alta densidad calórica, ¿el IEPS va integrado en el precio sin desglose (`ObjetoImp="03"` / o dentro de la base de IVA) o en qué casos debemos desglosarlo explícitamente como traslado `003`? |
| **F-04** | **Plazo límite de autofactura por QR** | Configurable por restaurante; por defecto **hasta el último día calendario del mes de la venta** (23:59 hora local del restaurante). | ¿Debemos permitir autofactura únicamente dentro del mismo mes calendario de la venta, dar 24–72 horas adicionales al inicio del mes siguiente antes de emitir la factura global, o aplicar alguna regla específica para restaurantes en RESICO? |
| **F-05** | **Solicitud de factura individual de un ticket ya incluido en Factura Global** | La autofactura pública bloquea el ticket si ya pertenece a una factura global timbrada e indica contactar a administración (para evaluar cancelación con motivo `04`). | ¿Conviene habilitar un flujo semiautomatizado para cancelar la global con motivo `04`, re-emitir la global sin ese ticket y emitir la nominativa, o el restaurante debe rechazar facturas individuales una vez cerrada la global del mes? |
| **F-06** | **Reglas vigentes de cancelación sin aceptación y plazo del buzón** | Se envían los 4 motivos SAT (`01`, `02`, `03`, `04`) y el estado `PENDIENTE_CANCELACION` queda controlado por la respuesta real del PAC/SAT. | Confirme por favor el monto vigente de cancelación sin aceptación del receptor (referencia verificada: hasta \$1,000 MXN y CFDI global `XAXX010101000`), el plazo vigente de emisión sin aceptación (24 horas vs. día hábil siguiente) y el plazo de respuesta del receptor (72 horas hábiles) en la RMF vigente del ejercicio actual. |

---

## 2. Preguntas de Catálogos, Regímenes y Conservación

| ID | Tema | Comportamiento Actual por Defecto en GastroManager MX | Pregunta Específica para el Contador |
| :---: | :--- | :--- | :--- |
| **F-07** | **Claves SAT sugeridas por defecto para restaurantes** | Sugerencia inicial en catálogo por tenant: `90101501` (*Restaurantes*) o `90101500` (*Establecimientos para comer y beber*), unidad `E48` (*Unidad de servicio*) o `H87` (*Pieza*), `ObjetoImp="02"`. | ¿Qué `ClaveProdServ` y `ClaveUnidad` recomienda como valor por defecto para: (a) platillos preparados en mesa, (b) bebidas sin alcohol, (c) bebidas alcohólicas y (d) servicio para llevar / domicilio? |
| **F-08** | **Periodicidad de Factura Global por Régimen Fiscal** | Configurable entre `01` Diario, `02` Semanal, `03` Quincenal y `04` Mensual (`05` Bimestral excluido por defecto salvo configuración explícita). | ¿Existe restricción adicional de periodicidad o de mes límite para emitir la factura global en restaurantes que tributan en **RESICO** (Personas Físicas `626` o Morales) frente al Régimen General (`601`)? |
| **F-09** | **IVA 8% en Franja Fronteriza Norte/Sur** | El motor de precios y el constructor CFDI soportan `ivaTasa = 0.08` cuando el emisor configura `0.08` y un CP fronterizo. | ¿Debemos validar contra una lista cerrada de Códigos Postales con estímulo fronterizo del SAT y exigir confirmación de que el restaurante cuenta con aviso vigente ante el SAT antes de permitir habilitar la tasa del 8%? |
| **F-10** | **Conservación legal de XML y PDF** | La aplicación prohíbe borrar XML/PDF (`REVOKE DELETE FROM app_user`) y provee exportación mensual ZIP (XML + PDF + CSV). | Para efectos del Art. 30 del CFF (5 años) y Art. 38 del Código de Comercio (10 años), ¿la exportación mensual ZIP descargada por el contador satisface el respaldo contable del restaurante, o requiere algún reporte adicional (por ejemplo, póliza de ingresos por método de pago)? |
| **F-11** | **Uso de CFDI en consumos de restaurante (`G03` vs `S01` vs `D...`)** | El portal de autofactura permite seleccionar de la tabla oficial `c_UsoCFDI` filtrada según persona física/moral y régimen del receptor. | ¿Conviene preseleccionar `G03` (*Gastos en general*) en el portal de autofactura advirtiendo al cliente que verifique su régimen y deducibilidad (ej. pagos en efectivo no deducibles en ciertos supuestos)? |
