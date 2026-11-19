> **BORRADOR GENERADO CON IA — REQUIERE REVISIÓN DE ABOGADO ANTES DE USARSE**

# Preguntas Abiertas para Revisión de Abogado y Contador Público (`PREGUNTAS-ABOGADO.md`)

**Fecha de elaboración:** 2026-11-19
**Propósito:** Consolidar las decisiones legales, contractuales y fiscales que requieren validación profesional antes de comercializar **GastroManager MX** en México y activar los borradores de `docs/legal/`.

---

## 1. Preguntas para Abogado Corporativo / Privacidad (México)

1. **Entidad operadora y jurisdicción:**
   - ¿Conviene operar inicialmente como Persona Física con Actividad Empresarial o constituir una S.A.S. / S.A.P.I. de C.V. antes de emitir contratos SaaS con restaurantes?
   - ¿Qué domicilio fiscal y fuero judicial (ciudad/estado) debe constar en los Términos y Condiciones y el Aviso de Privacidad?
2. **Vigencia reglamentaria tras la nueva LFPDPPP (DOF 20 de marzo de 2025):**
   - La reforma publicada el 20 de marzo de 2025 trasladó las facultades del extinto INAI a la **Secretaría Anticorrupción y Buen Gobierno (SABG)**. ¿Qué reglamento o lineamientos secundarios vigentes rigen actualmente los plazos de respuesta ARCO, las cláusulas mínimas del contrato Responsable–Encargado (DPA) y el formato oficial de aviso de vulneraciones ante la SABG?
3. **Validez probatoria de la aceptación electrónica versionada:**
   - Nuestra tabla inmutable `aceptaciones_legales` registra `tenantId`, `personalId`, `tipo`, `version`, `ipAddress`, `userAgent` y `fechaAceptacion` con `REVOKE UPDATE, DELETE` en PostgreSQL. ¿Es suficiente para acreditar consentimiento expreso B2B bajo el Código de Comercio, o recomienda añadir constancia de conservación de mensajes de datos conforme a la **NOM-151-SCFI-2016**?
4. **Topes de responsabilidad y aplicación de LFPC / Código de Comercio:**
   - ¿Es exigible en México el tope de responsabilidad de "últimos 12 meses de suscripción pagada" y la exclusión de daños indirectos frente a pequeños restaurantes (microempresas), o existe riesgo de que se considere cláusula abusiva?
5. **Transferencia internacional de datos con subencargados (Stripe, nube, correo):**
   - ¿El Aviso de Privacidad y el DPA requieren cláusula de consentimiento expreso adicional por las remisiones/transferencias internacionales a EE. UU., o quedan cubiertas bajo la excepción de relación jurídica necesaria y contratos de encargado?
6. **Plazo contractual de notificación de brechas Encargado -> Responsable:**
   - En el borrador de `CONTRATO-ENCARGADO-TRATAMIENTO.md` fijamos **24 horas** desde la confirmación de una vulneración para avisar al Restaurante (a fin de que éste cumpla la notificación inmediata del Art. 19 LFPDPPP a sus titulares). ¿Conviene ampliar a **48 o 72 horas** para evitar incumplimiento contractual por investigación forense inicial?
7. **Suspensión por falta de pago y retención de datos tras terminación:**
   - Si un restaurante deja de pagar tras los 7 días de gracia (`SUSPENDED`), ¿cuántos días exactos debemos mantener habilitada la exportación de solo lectura (30 vs. 60 días) antes de poder eliminar sus datos sin incurrir en responsabilidad civil o mercantil?

---

## 2. Preguntas para Contador Público / Especialista Fiscal (SAT — México)

1. **Conservación de 5 años (Art. 30 CFF) vs. 10 años (Art. 38 Código de Comercio):**
   - Cuando un cliente cancela su suscripción de GastroManager MX, ¿basta con entregarle el paquete exportable de XML/PDF de sus CFDI y reportes de cortes durante 30 días para que el contribuyente cumpla su obligación de conservación de 5/10 años, o el proveedor SaaS tiene alguna obligación solidaria de resguardo?
2. **Responsabilidad por factura global del público en general y propinas:**
   - En restaurantes en México, las propinas no suelen integrar la base del IVA si se entregan íntegras al personal (criterio normativo SAT `[VERIFICAR]`). ¿Cómo debe reflejarse la propina en el ticket impreso, en el corte de turno y en el CFDI global del día para evitar observaciones del SAT?
3. **Almacenamiento de Certificados de Sello Digital (CSD) y contraseña de llave privada:**
   - Si en Sprint 4 delegamos el timbrado a un PAC (ej. Facturapi) subiendo el `.cer` y `.key` directamente al PAC vía API sin guardar la llave privada en nuestra BD, ¿qué evidencia contractual debemos conservar con el restaurante y con el PAC para delimitar responsabilidades en caso de timbrado indebido?
4. **Facturación de nuestras propias suscripciones SaaS vía Stripe:**
   - Al cobrar suscripciones recurrentes en MXN con IVA a restaurantes mexicanos mediante Stripe, ¿debemos emitir un CFDI 4.0 de ingreso por cada cobro mensual/anual y automatizarlo en webhook `invoice.paid`, además de facturar el público en general por quienes no soliciten factura?
