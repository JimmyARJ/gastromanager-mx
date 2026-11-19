> **BORRADOR GENERADO CON IA — REQUIERE REVISIÓN DE ABOGADO ANTES DE USARSE**

# Acuerdo de Nivel de Servicio (SLA) — GastroManager MX

**Versión:** `v1.0`
**Fecha de publicación del borrador:** 2026-11-19

---

## 1. Objetivo de Disponibilidad Mensual
El Proveedor se compromete a hacer sus mejores esfuerzos comercialmente razonables para mantener la disponibilidad de la API y consola web de **GastroManager MX** en al menos **99.5%** mensual (`[VERIFICAR: compromiso comercial de 99.5% vs 99.9%]`), calculado como:

`Disponibilidad (%) = ((Minutos totales del mes - Minutos de indisponibilidad no programada) / Minutos totales del mes) * 100`

Esto equivale a un margen máximo de indisponibilidad no programada de aproximadamente **3 horas y 36 minutos al mes**.

## 2. Ventanas de Mantenimiento Programado
- Los mantenimientos planificados que requieran interrupción breve se realizarán preferentemente en horario de mínima operación restaurantera (**martes o miércoles entre 03:00 y 05:00 hora del Centro de México, CST**).
- Se notificará a los administradores del Restaurante con al menos **48 horas de anticipación** mediante aviso dentro de la plataforma o correo electrónico.
- Las ventanas de mantenimiento programado notificadas oportunamente no computan como indisponibilidad para efectos del SLA.

## 3. Tiempos Objetivo de Respuesta de Soporte
| Prioridad | Descripción | Tiempo Objetivo de Primera Respuesta | Canal |
| :--- | :--- | :--- | :--- |
| **P1 — Crítica** | Plataforma completamente inaccesible o imposibilidad de cobrar/sincronizar en múltiples tenants | `<= 1 hora` (horario operativo `08:00–23:00 CST`) (`[VERIFICAR]`) | Canal de emergencias / correo prioritario |
| **P2 — Alta** | Falla en KDS, impresión térmica en la nube o timbrado CFDI con operación parcial posible | `<= 4 horas hábiles` | Mesa de soporte |
| **P3 — Normal** | Dudas de uso, ajustes de reportes, incidentes visuales no bloqueantes | `<= 1 día hábil` | Mesa de soporte |

## 4. Objetivos de Recuperación ante Desastres
- **RPO (Recovery Point Objective):** `<= 5 minutos` (mediante respaldos continuos WAL de PostgreSQL y persistencia local offline del comandero).
- **RTO (Recovery Time Objective):** `<= 30 minutos` para restauración de servicio en la nube.

## 5. Exclusiones del SLA
No se considerará indisponibilidad imputable al Proveedor la derivada de:
1. Fallas en la conexión de internet local del Restaurante, red Wi-Fi/LAN interna, impresoras térmicas o equipo físico de caja (cubiertas operativamente por el modo offline en efectivo).
2. Interrupciones en servicios de terceros fuera del control directo del Proveedor (servicios del SAT, PAC, Stripe o DNS externos).
3. Casos fortuitos o fuerza mayor, ataques DDoS masivos o suspensiones por falta de pago (`SUSPENDED`) o incumplimiento de la Política de Uso Aceptable.

## 6. Créditos de Servicio (`[VERIFICAR: política comercial]`)
En caso de que la disponibilidad mensual verificada sea inferior al **99.5%**, el Cliente con cuenta al corriente podrá solicitar por escrito dentro de los **10 días hábiles** posteriores al cierre de mes un crédito aplicable a su siguiente factura mensual:
- Entre `99.0%` y `99.49%`: **10%** de la cuota mensual del periodo afectado.
- Menor a `99.0%`: **25%** de la cuota mensual del periodo afectado (tope máximo mensual).

Los créditos de servicio constituyen el remedio exclusivo por incumplimiento de niveles de disponibilidad y no son canjeables por efectivo (`[VERIFICAR]`).
