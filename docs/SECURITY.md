# Modelo de Seguridad y Amenazas (Threat Model)

## 1. Identificación y Autenticación
- **No se usan contraseñas estáticas**: El login en POS exige username + PIN de acceso.
- **Timing Attacks**: Para evitar ataques de enumeración de usuarios (adivinar qué usuarios existen midiendo la latencia), se compara contra un *dummy hash* de crypt si el usuario no existe, igualando los tiempos de respuesta.
- **Fuerza Bruta**: 5 intentos fallidos resultan en un bloqueo de 15 minutos en memoria de base de datos.
- **Revocación Inmediata**: El modelo de datos incluye 	oken_version. Si un PIN cambia, se incrementa, dejando inservibles todos los JWT previos activos.

## 2. Aislamiento de Datos
- Un error de programación (olvidar un WHERE clause) no expondrá datos gracias al **PostgreSQL RLS** en modo FORCE.
- El acceso del backend (pp_user) no tiene capacidad de by-pass.

## 3. Autorización por Defecto (Default-Deny)
- Ninguna ruta de la API está abierta por accidente. Si un ingeniero crea un nuevo endpoint y no lo etiqueta explícitamente con @RequirePermissions(), el servidor lanzará automáticamente 403 Forbidden.

## 4. Auditoría Inmutable (Append-Only)
- Toda acción sensible se graba en udit_log. 
- Se ha revocado UPDATE y DELETE para el rol pp_user. Si la API es comprometida, el atacante no puede borrar su rastro.

## Lo que falta (Deuda Técnica Consciente)
- Refresh Tokens: Actualmente el JWT de turno vive 12 horas.
- Rotación de JWT_SECRET automática.
- Integración de Rate Limiting por IP dura (Redis o similar) en lugar de throttling simple.
