# Guía de Usuario — GastroManager MX

**Versión del sistema:** 1.0 (Sprints 0–4 + Hardening)  
**Público objetivo:** Dueños de restaurante, gerentes, cajeros, meseros y personal de cocina (KDS).

---

## 1. Introducción y Acceso al Sistema

**GastroManager MX** es una plataforma web y PWA (_Progressive Web App_) diseñada para operar restaurantes en México (taquerías, cafeterías y restaurantes casuales) desde cualquier navegador moderno en PC, laptop o tableta táctil.

### 1.1 Requisitos para el Usuario Final

- Navegador actualizado (Google Chrome, Microsoft Edge o Safari).
- Conexión a internet para operación normal y timbrado CFDI (cuenta con **Modo Offline de Emergencia** para seguir tomando órdenes y cobrando en efectivo si falla el internet del local).
- _Opcional para impresión térmica directa:_ Agente Local de Impresión (`@gastromanager/print-agent`) corriendo en la PC de caja conectada por red LAN (puerto TCP `9100`) a las impresoras de 58 mm u 80 mm.

### 1.2 Registro de un Nuevo Restaurante o Inicio de Sesión

1. Ingresa a la URL de la aplicación (en entorno local: `http://localhost:3000`).
2. **Para dar de alta un restaurante nuevo:** haz clic en **Registrar restaurante**, captura el nombre comercial, identificador único (_slug_, ej. `mi-taqueria`), nombre del administrador, usuario y contraseña, marca la casilla de aceptación de **Términos y Condiciones** y **Aviso de Privacidad**, y presiona **Crear cuenta** (inicia con 14 días de prueba en plan **PRO**).
3. **Para iniciar sesión en un restaurante existente:** ingresa el **Identificador del restaurante (_slug_)**, tu **usuario** y **contraseña** (o **PIN rápido de 4 dígitos** en terminales compartidas).

### 1.3 Credenciales del Restaurante Demo (Entorno de Pruebas / Evaluación)

Si ejecutaste la semilla de datos (`npx prisma db seed`), puedes probar cada perfil con el restaurante **`tacos-el-patron`**:

| Rol                       | Usuario   | Contraseña   | PIN Rápido | Alcance Principal                                                                                 |
| :------------------------ | :-------- | :----------- | :--------: | :------------------------------------------------------------------------------------------------ |
| **Administrador (Dueño)** | `admin`   | `admin123`   |   `0000`   | Acceso total, configuración fiscal/CSD, personal, suscripción y reportes.                         |
| **Gerente**               | `maria.g` | `gerente123` |   `5678`   | Autorización con PIN (descuentos/cancelaciones), inventario, cortes y cancelación CFDI.           |
| **Cajero**                | `laura.c` | `cajero123`  |   `4321`   | Apertura/cierre de turno, cobros (efectivo/tarjeta/transferencia), tickets y emisión CFDI.        |
| **Mesero**                | `pedro.m` | `mesero123`  |   `1234`   | Mapa de mesas, toma de comandas por rondas, envío a cocina y facturación de orden.                |
| **Cocinero (KDS)**        | `juan.c`  | `cocina123`  |   `9999`   | Pantalla de cocina en tiempo real (_Kitchen Display System_) para preparar y despachar platillos. |

> **Nota sobre Aceptación Legal:** La primera vez que un colaborador inicia sesión (o cuando se publica una nueva versión de los Términos o Aviso de Privacidad), el sistema presenta un modal obligatorio para revisar y aceptar los documentos vigentes antes de operar.

---

## 2. Flujo Diario de Operación del Restaurante

### Paso 1 — Configuración Inicial (Solo la primera vez, rol `admin`)

En el menú lateral izquierdo, entra a **Configuración** (`/configuracion`):

1. **Zonas y Mesas:** Crea las áreas de tu local (ej. _Salón Principal_, _Terraza_, _Barra_) y da de alta las mesas indicando su número y capacidad.
2. **Catálogo / Menú:** Crea categorías (ej. _Tacos_, _Bebidas_, _Entradas_) y registra tus platillos con precio de venta (IVA 16% incluido por defecto) y disponibilidad.
3. **Personal y Roles:** Registra a tus colaboradores asignándoles su rol (`gerente`, `cajero`, `mesero`, `cocinero`) y un PIN de 4 dígitos.
4. **Impresoras Térmicas:** Configura las estaciones de impresión (ej. _Cocina Caliente_, _Barra_, _Caja_), ancho de papel (`80 mm` o `58 mm`) e IP local de cada impresora; presiona **Imprimir prueba** para validar acentos y corte de papel.

### Paso 2 — Apertura de Turno de Caja (`cajero` / `gerente` / `admin`)

Antes de cobrar cualquier cuenta debe existir un turno abierto:

1. Ve a **Configuración -> Turnos y Caja** (o desde el aviso en el Comandero).
2. Captura el **Fondo inicial de caja** en efectivo (ej. `$1,000.00`) y haz clic en **Abrir Turno**.

### Paso 3 — Toma de Orden y Envío a Cocina en el Comandero (`/comandero`)

1. Selecciona la zona y haz clic sobre una **mesa disponible** (color verde), indica el número de comensales y abre la cuenta.
2. Toca los platillos y bebidas del catálogo para agregarlos a la orden; puedes añadir **notas para cocina** (ej. _sin cebolla_, _bien cocido_) y modificadores.
3. Presiona **Enviar a Cocina**:
   - El sistema agrupa los nuevos platillos en una **Ronda** (Ronda 1, Ronda 2, etc.).
   - Notifica instantáneamente a la pantalla de cocina (**KDS**) mediante eventos en tiempo real (SSE).
   - Encola automáticamente la **comanda térmica** por estación (cocina/barra) y descuenta del inventario los insumos de las recetas correspondientes.
4. _Descuentos o cancelaciones:_ Si se requiere cancelar un renglón ya enviado a cocina o aplicar un descuento, el sistema solicitará el **PIN de autorización** de un gerente o administrador y el motivo, registrándolo en la bitácora de auditoría.

### Paso 4 — Preparación en Pantalla de Cocina — KDS (`/cocina`)

1. El personal de cocina abre `/cocina` en una pantalla o tableta dedicada.
2. Las comandas aparecen ordenadas por antigüedad con semáforo de tiempo de espera, número de mesa, mesero, ronda y notas resaltadas.
3. El cocinero avanza el estado de cada platillo (**Pendiente -> En preparación -> Listo**), actualizando en vivo la vista del mesero.

### Paso 5 — Cobro de Cuenta, Propina e Impresión de Ticket (`/comandero`)

1. Selecciona la mesa ocupada y presiona **Cobrar Cuenta**.
2. Elige el método de pago (**Efectivo**, **Tarjeta** o **Transferencia**; también puedes registrar **pagos mixtos** o dividir la cuenta) y captura la **propina** si aplica.
3. Confirma el cobro y presiona **Cerrar Orden**:
   - Se imprime (o muestra en pantalla) el **Ticket de Venta** con desglose exacto de Subtotal e IVA, total en MXN y un **Código QR firmado de Autofactura CFDI 4.0**.
   - La mesa pasa a estado _Sucia / Por limpiar_ para que el mesero la libere cuando esté lista para el siguiente cliente.

### Paso 6 — Cierre de Turno y Arqueo Ciego (Corte X / Corte Z)

Al finalizar la jornada en **Turnos y Caja**:

- **Corte X (Parcial):** Consulta informativa de ventas acumuladas sin cerrar el turno.
- **Corte Z (Cierre Ciego):** El cajero cuenta físicamente los billetes y monedas del cajón e ingresa únicamente el **Efectivo físico contado** (sin ver primero cuánto esperaba el sistema). Al confirmar, el sistema calcula el efectivo esperado, registra cualquier sobrante o faltante de forma inmutable e imprime la tira térmica del **Corte Z**.

---

## 3. Modo Offline de Emergencia (Sin Internet)

Si se cae el internet del restaurante a mitad del turno:

1. Aparecerá una **barra superior de estado Offline** indicando cuántas operaciones están guardadas localmente en el dispositivo (`IndexedDB Outbox`).
2. Puedes **seguir abriendo órdenes, agregando platillos y cobrando cuentas en efectivo** usando el catálogo previamente sincronizado. Los tickets mostrarán un folio provisional claramente identificado.
3. _Restricciones de seguridad en modo offline:_ No se procesan cobros con terminal bancaria integrada ni timbrado CFDI (requieren red con terceros).
4. **Reconexión automática:** En cuanto vuelve el internet, el sistema sincroniza en lote todas las operaciones pendientes sin pérdidas ni cobros duplicados. Si detecta alguna discrepancia (ej. cambio de precio mientras estaba desconectado), marca la orden en **Requiere Revisión** para que el gerente la resuelva con un clic.

---

## 4. Inventario, Recetas y Control de Costos (`/inventario`)

Disponible para planes **PRO** y **ENTERPRISE**:

- **Insumos y Carga CSV:** Registra materias primas (`kg`, `g`, `L`, `ml`, `pza`), stock mínimo configurable de alerta y carga catálogos por CSV.
- **Proveedores y Compras:** Al registrar una recepción de mercancía, el sistema recalcula automáticamente el **Costo Promedio Ponderado (CPP)** de cada insumo con precisión de 4 decimales.
- **Recetas (Escandallos) y Food Cost:** Vincula cada platillo del menú con sus ingredientes y porcentaje de merma esperada. El panel muestra al instante el costo teórico de la receta, margen bruto y **% de Food Cost** frente al precio sin IVA.
- **Conteo Físico:** Captura las existencias reales en almacén; el servidor genera movimientos `AJUSTE` auditados por las diferencias y resalta alertas de stock bajo o agotado.

---

## 5. Facturación Electrónica CFDI 4.0 (`/facturacion` y QR Público)

> **Nota importante:** En entorno de demostración o mientras no se conecten credenciales de un PAC autorizado por el SAT, el sistema timbra mediante un proveedor simulado de pruebas (`FakeFiscalProvider`) claramente identificado.

### 5.1 Configuración del Emisor y CSD (Rol `admin`)

1. Ingresa a **Facturación -> Asistente Fiscal**.
2. Captura el **RFC**, **Razón social en mayúsculas** (exactamente igual a la Constancia de Situación Fiscal, sin _S.A. de C.V._), **Régimen Fiscal SAT**, **Código Postal de expedición**, series (`GM` / `GLB`) y plazo límite de autofactura.
3. Sube los archivos **`.cer`**, **`.key`** y la contraseña del **Certificado de Sello Digital (CSD)** vigente (la llave privada y contraseña jamás se vuelven a mostrar ni quedan en logs).
4. Asigna las claves SAT (`ClaveProdServ`, `ClaveUnidad`, `ObjetoImp`) a tus productos del menú.

### 5.2 Tres Formas de Facturar

1. **Autofactura del Comensal por QR (`/autofactura/[token]`):** El cliente escanea con su celular el código QR impreso en su ticket, verifica el monto de su consumo (sin propina), captura su RFC, Nombre/Razón Social, Código Postal fiscal, Régimen y Uso de CFDI, y descarga de inmediato su **XML y PDF**.
2. **Facturación en Caja o Comandero:** Desde una orden cerrada en `/comandero`, el mesero o cajero presiona **Facturar (CFDI 4.0)**, busca un cliente frecuente o captura los datos fiscales y emite el comprobante.
3. **Factura Global del Periodo:** Al cierre del día, semana o mes en `/facturacion -> Global y Contador`, revisa la conciliación automática (excluye tickets ya facturados individualmente y órdenes canceladas) y emite el CFDI Global a `XAXX010101000` (_PÚBLICO EN GENERAL_).

### 5.3 Cancelación y Exportación Mensual para el Contador

- **Cancelación SAT:** Usuarios `admin` o `gerente` pueden cancelar un CFDI indicando el motivo oficial del SAT (`01` con UUID sustituto, `02`, `03` o `04` en factura global) y consultar su estatus ante el SAT. Cancelar un CFDI **nunca cancela la orden ni el cobro en caja**.
- **Paquete Mensual ZIP:** En `/facturacion -> Global y Contador`, elige año y mes y presiona **Descargar ZIP Mensual** para obtener `CFDI-YYYY-MM.zip` con el resumen `CSV` conciliado, todos los `XML`, `PDF` y acuses de cancelación listos para contabilidad.
