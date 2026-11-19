> **BORRADOR GENERADO CON IA — REQUIERE REVISIÓN DE ABOGADO ANTES DE USARSE**

# Política de Uso Aceptable (AUP) — GastroManager MX

**Versión:** `v1.0`
**Fecha de publicación del borrador:** 2026-11-19

---

## 1. Propósito
Esta Política de Uso Aceptable establece las reglas de comportamiento técnico y operativo obligatorias para todos los restaurantes clientes y sus usuarios al utilizar **GastroManager MX**, con el fin de proteger la estabilidad del servicio multi-tenant, la seguridad de la información y el cumplimiento legal.

## 2. Usos Prohibidos
Queda estrictamente prohibido utilizar GastroManager MX para:
1. **Evasión fiscal o fraude:** Alterar, simular o manipular comprobantes fiscales digitales (CFDI), cortes de caja o registros contables para fines ilícitos, lavado de dinero o defraudación fiscal.
2. **Intrusión y pruebas no autorizadas:** Ejecutar escaneos de vulnerabilidades, pruebas de penetración, ataques de denegación de servicio (DoS/DDoS), fuerza bruta sobre credenciales o intentos de acceder a datos de otro restaurante (tenant) sin autorización expresa y por escrito del Proveedor.
3. **Abuso de credenciales:** Compartir cuentas de rol `admin` o `gerente` entre múltiples personas físicas en lugar de crear cuentas nominales por empleado, o reutilizar credenciales de agentes locales de impresión (`gmpa_...`) entre establecimientos no autorizados.
4. **Almacenamiento indebido de datos prohibidos:** Introducir números completos de tarjetas bancarias (PAN/CVV), contraseñas de terceros o datos personales sensibles (salud, biométricos, etc.) en campos de notas, comentarios o descripciones de productos.
5. **Ingeniería inversa y reventa no autorizada:** Descompilar, copiar o revender el acceso a la plataforma o automatizar extracciones masivas (`scraping`) fuera de las APIs documentadas.
6. **Contenido ilícito o malicioso:** Cargar archivos con código malicioso (malware, scripts incrustados en CSV) o contenido que infrinja derechos de autor o leyes vigentes en México.

## 3. Límites de Uso Razonable (Fair Use)
La API aplica controles de tasa (`rate limiting`) para proteger la disponibilidad de todos los restaurantes en la infraestructura compartida. El consumo automatizado excesivo que degrade la operación de otros tenants podrá ser limitado temporalmente.

## 4. Medidas ante Incumplimiento
Ante una violación verificada o sospecha fundada de compromiso de seguridad, el Proveedor podrá:
1. Revocar sesiones activas o limitar temporalmente las credenciales afectadas.
2. Suspender preventivamente el acceso del usuario o del tenant cuando exista riesgo inminente para la plataforma o para otros clientes, notificando al administrador registrado.
3. Terminar la relación contractual por incumplimiento grave cuando el Cliente no remedie la infracción dentro del plazo notificado (`[VERIFICAR: plazo de remediación y derecho de audiencia]`).
