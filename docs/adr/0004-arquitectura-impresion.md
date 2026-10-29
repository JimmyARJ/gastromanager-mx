# ADR 0004: Arquitectura de Impresión Térmica (ESC/POS) y Agente Local en Caja

## Estado
Aceptado

## Fecha
2026-10-21

## Contexto y Desafío Técnico
GastroManager MX requiere que las comandas salgan impresas automáticamente en la impresora de cocina y que los tickets de cobro y cortes de turno salgan en la impresora de caja. Esto debe operar con fluidez tanto en operación habitual en la nube (Online) como en contingencia si el restaurante se queda sin conexión a internet (Offline).

Los desafíos técnicos principales son:
1. **Restricción de Sockets en Navegadores:** Los navegadores web estándar (Chrome, Safari, Firefox) no pueden abrir sockets TCP directos (puerto 9100) hacia impresoras de red locales por motivos de seguridad del sandbox web.
2. **Contenido Mixto (Mixed Content) y Private Network Access (PNA):** Una aplicación servida bajo HTTPS (`https://app.gastromanager.mx`) tiene estrictamente bloqueadas las peticiones `fetch`/`XMLHttpRequest` hacia orígenes HTTP privados (`http://192.168.x.x` o `http://localhost`) en la mayoría de navegadores modernos, a menos que se configure una infraestructura compleja de certificados locales.
3. **Restricción de Hardware:** El restaurante cuenta con una PC de caja con Windows y no dispone de impresoras propietarias de nube costosas; utiliza hardware térmico estándar ESC/POS (o simuladores durante desarrollo).

## Opciones Evaluadas

| Criterio (Prioridad) | Opción A: Agente Local en PC de Caja (Windows) | Opción B: Impresoras Cloud (CloudPRNT / Server Direct) | Opción C: WebUSB / WebSerial desde Navegador |
| :--- | :---: | :---: | :---: |
| **1. Funciona en LAN sin internet** | **SÍ** (comunicación directa en LAN) | **NO** (falla sin internet) | **Parcial** (solo periférico local) |
| **2. Sin instalaciones en tablets** | **SÍ** (tablets solo usan navegador) | **SÍ** | **NO** (requiere permisos USB/OTG; no en iOS) |
| **3. Simple para personal no técnico** | **SÍ** (instalador Windows único) | Media (configurar URLs en impresora) | Baja (emparejar USB por dispositivo) |
| **4. Soporta cocina (red) y caja (USB)** | **SÍ** (TCP 9100 + USB spooler) | **NO** (solo modelos propietarios caros) | **NO** (no soporta cocina por red) |

### Análisis de Opciones:
- **Opción B (Descartada):** Incumple el criterio prioritario #1. Si se corta el enlace a internet, la impresora no puede consultar el servidor en la nube y la operación del restaurante se detiene. Además, encarece el hardware obligando a adquirir modelos de gama alta (\$8,000+ MXN) en lugar de impresoras estándar (\$1,200 - \$2,500 MXN).
- **Opción C (Descartada):** Incumple el criterio #4 y #2. WebUSB no puede enviar comandas por WiFi a la cocina (puerto TCP 9100). Asimismo, Apple Safari en iOS/iPadOS no implementa WebUSB ni WebSerial por política de seguridad, impidiendo el uso de iPads para meseros.
- **Opción A (Seleccionada):** Cumple con los 4 criterios en su totalidad y coincide con la opción por defecto. El spike técnico (`scripts/spike-escpos.js`) demostró con éxito la emisión de comandos binarios ESC/POS (inicialización `1B 40`, estilos, alineación y corte `1D 56`) a través de un socket TCP 9100 simulado.

## Decisión de Diseño
Se adopta la **Opción A: Agente Local de Impresión en la PC de Caja (Windows)**.

### Flujo de Impresión y Resolución de Contenido Mixto:
1. **Modo Online (Operación Habitual):**
   - El mesero envía la comanda desde su tablet a `https://app.gastromanager.mx`.
   - La API en la nube procesa la orden, descuenta inventario y emite un evento/job de impresión asociado al `tenantId`.
   - El Agente Local en la PC de caja mantiene una conexión saliente (SSE / WebSocket / Long-Polling) con la nube. Como la conexión la inicia el agente, **no se requiere abrir puertos en el router del restaurante ni configurar IP pública fija**.
   - El Agente recibe el payload, genera los bytes ESC/POS y los despacha por socket TCP 9100 a la impresora de cocina y/o vía USB a la impresora de caja.
   - Las tablets no realizan ninguna llamada local; se elimina al 100% el problema de contenido mixto en modo online.

2. **Modo Offline (Contingencia por Caída de Internet):**
   - La PC de caja (equipo permanente con Windows) expone un servidor/relay HTTP local en la red LAN (`http://caja.local:3001` o IP fija de la caja).
   - En caída de WAN, el navegador de las tablets carga la PWA desde la caché del Service Worker y guarda pedidos en IndexedDB.
   - Para enviar comandas e imprimir en contingencia, las tablets apuntan al origen local de la PC de caja o el personal utiliza la PC de caja como punto maestro de cobro e impresión hasta el restablecimiento del enlace.

## Limitaciones Comerciales y Operativas (Para Conocimiento del Dueño)
1. **Dependencia de la PC de Caja:** La PC de caja debe permanecer encendida durante el horario de servicio para que las comandas y tickets se impriman automáticamente.
2. **Red Local Estable:** Las impresoras de red (cocina) deben contar con una IP estática o reserva DHCP en el router del restaurante para evitar que cambien de dirección al reiniciar el módem.
3. **Corte Eléctrico:** Si se corta la energía del restaurante y no hay respaldo UPS en el módem/router y PC de caja, la comunicación LAN se interrumpe.
4. **Compatibilidad:** Soporta cualquier impresora térmica ESC/POS estándar de 80 mm o 58 mm (Epson, Star, Xprinter, EC Line, Qian, etc.) conectada por cable Ethernet o USB.
