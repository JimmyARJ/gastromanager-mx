# Sprint 0 - Línea Base (Reconocimiento)

## 1. Estado del Entorno y Repositorio
- **Git**: Historial limpio. El archivo .env nunca ha sido expuesto en los commits.
- **Docker**: No disponible en el host Windows actual. Se usará una base de datos local (gastromanager_test) en lugar de contenedores para las pruebas de CI.
- **Validaciones**: El build de Next.js y NestJS es exitoso. Sin embargo, el script 	ypecheck global no existe en package.json y el script de lint tiene problemas de sintaxis con Turbo.

## 2. Hallazgos Arquitectónicos y Anti-patrones
Se realizó un rastreo exhaustivo en el código encontrando vulnerabilidades y deuda técnica que abordaremos en este sprint:
- **x-tenant-id (1 uso)**: Detectado en el middleware CLS (pp.module.ts). Permite suplantación de tenant al no extraerse estrictamente del JWT validado.
- **tx.tenant.findFirst / prisma.tenant (4 usos)**: Confirma la vulnerabilidad de la tabla 	enants, la cual actualmente carece de RLS aislado (se solucionará en el Paso 2).
- **Tipado Débil (: any) (24 usos)**: Propagado en el frontend y backend.
- **Lógica Financiera Frágil (|| 0) (4 usos)**: Riesgo de inconsistencia en el núcleo monetario.
- **Folios Inseguros (Math.random) (1 uso)**: Sistema de generación de tickets no apto para concurrencia.
- **Almacenamiento Local (localStorage) (4 usos)**: Usado para almacenar el token en la sesión actual.

## 3. Conclusión
La base de código es funcional (MVP), pero carece de la robustez requerida para un entorno *production-ready*. Los modelos de Prisma están completos, pero la capa de aplicación permite saltos de contexto. Se continuará con el Paso 1 (Infraestructura de pruebas) para blindar los cambios.
