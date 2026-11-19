> **BORRADOR GENERADO CON IA — REQUIERE REVISIÓN DE ABOGADO ANTES DE USARSE**

# Términos y Condiciones de Uso del Servicio SaaS — GastroManager MX

**Versión:** `v1.0`
**Fecha de publicación del borrador:** 2026-11-19
**Jurisdicción aplicable:** Estados Unidos Mexicanos (`[VERIFICAR: Ciudad y Estado de los tribunales competentes]`)

---

## 1. Identidad del Proveedor y Objeto
El presente instrumento regula el acceso y uso de la plataforma de software como servicio (**GastroManager MX**), operada por `[VERIFICAR: Razón Social o Persona Física con Actividad Empresarial]`, con RFC `[VERIFICAR: RFC]` y domicilio en `[VERIFICAR: Domicilio fiscal completo]` (en adelante, el **"Proveedor"**), a favor de la persona física o moral que contrata una cuenta de restaurante (en adelante, el **"Cliente"** o **"Restaurante"**).

GastroManager MX provee herramientas digitales para la operación de restaurantes en México: comandero (POS), pantalla de cocina (KDS), control de inventario y recetas, cortes de turno, cola de impresión térmica, operación offline en efectivo y módulos de suscripción y preparación para emisión de CFDI 4.0 a través de un Proveedor Autorizado de Certificación (PAC).

## 2. Registro, Aceptación Versionada y Capacidad Legal
1. El acceso operativo a la plataforma requiere que el Cliente y sus usuarios autorizados acepten expresamente la versión vigente de estos Términos y Condiciones y del Aviso de Privacidad.
2. El sistema conserva una bitácora inmutable de aceptación (identificador de usuario, restaurante, versión aceptada, fecha y hora UTC e información de red) como evidencia de consentimiento electrónico (`[VERIFICAR: suficiencia probatoria conforme al Código de Comercio y NOM-151-SCFI-2016 si aplica]`).
3. Cuando el Proveedor publique una nueva versión sustancial (`v1.1`, `v2.0`, etc.), la plataforma solicitará la re-aceptación informada antes de continuar operando los módulos administrativos.

## 3. Planes, Periodo de Prueba, Facturación y Gracia
1. **Periodo de prueba (`TRIALING`):** Todo restaurante nuevo cuenta con un periodo de prueba inicial de **14 días naturales** con funciones del plan `PRO` (`[VERIFICAR: condiciones comerciales de prueba y conversión]`).
2. **Planes comerciales:** `ESENCIAL` (límites operativos base) y `PRO` (límites ampliados, KDS completo, inventario avanzado y timbrado). Las tarifas vigentes en pesos mexicanos (MXN) más IVA se publican en el portal de suscripción.
3. **Cobro recurrente:** Los cargos se procesan mediante **Stripe** en modalidad mensual o anual anticipada. El Proveedor no almacena números completos de tarjetas bancarias ni códigos CVV.
4. **Periodo de gracia (`PAST_DUE`) y suspensión (`SUSPENDED`):** Ante un fallo de cobro, el Cliente conserva un periodo de gracia de **7 días naturales** para regularizar su pago. Concluida la gracia sin pago, la cuenta pasa a modo de solo lectura / suspendido, permitiendo la exportación de sus datos fiscales y operativos durante `[VERIFICAR: 30 / 60 días naturales]` antes de la baja definitiva.

## 4. Responsabilidades del Cliente y Naturaleza Fiscal
1. El Cliente es el único responsable de la veracidad de los datos fiscales, precios, tasas de IVA/IEPS, folios de CFDI y declaraciones ante el Servicio de Administración Tributaria (SAT).
2. GastroManager MX es una herramienta tecnológica de apoyo operativo y **no presta servicios de asesoría contable, fiscal ni legal**.
3. El Cliente es responsable de asignar roles mínimos necesarios (RBAC), revocar de inmediato a empleados dados de baja y resguardar las credenciales de sus dispositivos de caja y agentes locales de impresión (`gmpa_...`).

## 5. Propiedad Intelectual y Datos del Cliente
1. Todo el código fuente, arquitectura, marcas, interfaces y documentación de GastroManager MX son propiedad exclusiva del Proveedor.
2. El Cliente conserva la titularidad plena de los datos operativos, recetas, inventarios, clientes y registros comerciales que ingrese en la plataforma. El Proveedor solo los trata conforme a la instrucción del Cliente y al Contrato de Encargado de Tratamiento (`CONTRATO-ENCARGADO-TRATAMIENTO.md`).

## 6. Operación Offline y Limitaciones Técnicas
1. El modo offline permite tomar órdenes y cobrar en efectivo en caso de interrupción de internet, sincronizándolas al restablecer la conexión mediante llaves de idempotencia.
2. El Cliente reconoce que el cobro con tarjeta en terminales externas, el timbrado de CFDI ante el SAT y la actualización de suscripción requieren conectividad a internet activa.
3. El Proveedor no será responsable por pérdidas de datos causadas por el borrado manual de almacenamiento del navegador (`IndexedDB`) antes de sincronizar o por fallas eléctricas/físicas en el equipo local de caja.

## 7. Limitación de Responsabilidad y Garantía
En la máxima medida permitida por la legislación mexicana aplicable (`[VERIFICAR: límites válidos bajo Código de Comercio y LFPC si el cliente es microempresa]`), la responsabilidad acumulada del Proveedor derivada de estos Términos no excederá el monto total efectivamente pagado por el Cliente en los **últimos 12 meses** previos al evento que origine la reclamación.

## 8. Cancelación, Terminación y Portabilidad
El Cliente puede cancelar su suscripción en cualquier momento desde el portal de facturación; el servicio permanecerá activo hasta el fin del periodo pagado. Previo a la eliminación definitiva conforme a la Política de Retención y Eliminación, el Cliente podrá exportar sus catálogos y registros en formatos estándar (CSV/JSON).

## 9. Modificaciones, Ley Aplicable y Jurisdicción
El Proveedor notificará cambios materiales con al menos **15 días naturales** de anticipación (`[VERIFICAR: plazo]`). Estos Términos se rigen por las leyes federales de los Estados Unidos Mexicanos y, en lo aplicable, la legislación mercantil vigente. Para cualquier controversia, las partes se someten a los tribunales competentes de `[VERIFICAR: Ciudad y Estado]`, renunciando a cualquier otro fuero.
