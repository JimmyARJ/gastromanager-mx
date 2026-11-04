# Guía de Instalación de Impresoras Térmicas y Agente Local — GastroManager MX

Esta guía está escrita paso a paso para el encargado, dueño del restaurante o técnico instalador. No requiere conocimientos de programación.

---

## 1. Requisitos antes de empezar
1. **PC de Caja con Windows 10 o Windows 11** encendida durante el turno y conectada a la misma red local (cable Ethernet o Wi-Fi) que las impresoras.
2. **Node.js 20 LTS** instalado en la PC de Caja.
3. **Impresoras térmicas compatibles con ESC/POS** (58 mm u 80 mm), por ejemplo:
   - *Cocina / Barra:* Impresora con puerto de red Ethernet (ej. Epson TM-T20III Ethernet, Star TSP143III LAN, Xprinter / 3nStar 80 mm LAN).
   - *Caja:* Impresora conectada por cable USB a la PC de Caja o por cable de red Ethernet (con cajón de dinero conectado al puerto RJ11 de la impresora).

---

## 2. Paso 1: Conectar las Impresoras Físicas

### Opción A — Impresora de Cocina o Barra por Cable de Red (Ethernet TCP 9100)
1. Conecte la impresora a la corriente y conecte un cable de red Ethernet desde la impresora hasta el módem o switch del restaurante.
2. Obtenga la dirección IP fija de la impresora (la mayoría de las impresoras imprimen su configuración si la enciende manteniendo presionado el botón **FEED** durante 5 segundos).
   - *Ejemplo de IP:* `192.168.1.200`, Puerto: `9100`.
3. Recomendación: Configure en su módem/router una **reserva DHCP (IP fija)** para esa impresora para que no cambie si se va la luz.

### Opción B — Impresora de Caja por Cable USB en Windows
1. Conecte la impresora por USB a la PC de Caja e instale su controlador de Windows.
2. Abra **Panel de control > Dispositivos e impresoras** (o **Configuración > Bluetooth y dispositivos > Impresoras y escáneres**).
3. Haga clic derecho sobre la impresora térmica > **Propiedades de impresora** > pestaña **Uso compartido**.
4. Marque la casilla **"Compartir esta impresora"** y asigne un nombre corto sin espacios ni acentos, por ejemplo:
   - `EPSON_CAJA`
5. Haga clic en **Aceptar**. El Agente Local enviará los tickets a `\\localhost\EPSON_CAJA`.

---

## 3. Paso 2: Dar de Alta las Impresoras y el Ruteo en GastroManager MX

1. Inicie sesión en **GastroManager MX** con una cuenta de **Administrador** o **Gerente**.
2. En el menú lateral izquierdo, entre a **Config** y seleccione la pestaña **Impresoras**.
3. En el formulario **Agregar Impresora**, capture cada equipo:
   - **Impresora de Cocina:**
     - Nombre: `Cocina Caliente`
     - Estación / Tipo: `Cocina`
     - Conexión: `Red (TCP 9100)`
     - Dirección IP: `192.168.1.200` | Puerto: `9100`
     - Ancho de papel: `80 mm` (o `58 mm` según su rollo)
     - Marque **Estación predeterminada** y haga clic en **Guardar Impresora**.
   - **Impresora de Barra (opcional):**
     - Nombre: `Barra Bebidas`, Tipo: `Barra`, Conexión: `Red (TCP 9100)`, IP: `192.168.1.201`, Puerto: `9100`.
   - **Impresora de Caja:**
     - Nombre: `Caja Principal`, Tipo: `Caja`, Conexión: `USB Windows`, Recurso compartido: `EPSON_CAJA` (o `Red (TCP 9100)` si también es de red).
4. En la sección **Ruteo por Categoría → Estación**, elija qué impresora debe imprimir cada categoría del menú (por ejemplo: *Tacos y Platillos* → `Cocina Caliente`, *Bebidas y Coctelería* → `Barra Bebidas`) y haga clic en **Guardar Ruteo**.

---

## 4. Paso 3: Emparejar e Instalar el Agente Local en la PC de Caja

1. Dentro de **Config > Impresoras**, vaya al bloque **Agente Local de Impresión (PC de Caja)**.
2. Escriba un nombre identificativo (ej. `PC Caja Principal`) y haga clic en **Generar Código de Emparejamiento**.
3. Aparecerá en pantalla un código único de 9 caracteres con formato **`GM-XXXXXX`** (válido durante 15 minutos).
4. En la **PC de Caja Windows**, abra **PowerShell como Administrador** (clic derecho en el menú Inicio > *Terminal (Administrador)* o *PowerShell (Administrador)*).
5. Ejecute el instalador automático del servicio de Windows incluido en `apps/print-agent/scripts/install-windows-service.ps1`:

```powershell
powershell -ExecutionPolicy Bypass -File "C:\gastromanager-mx\apps\print-agent\scripts\install-windows-service.ps1" `
  -ApiBaseUrl "https://su-dominio.gastromanager.mx/api" `
  -PairingCode "GM-XXXXXX"
```

### ¿Qué hace este comando automáticamente?
- Canjea el código de un solo uso `GM-XXXXXX` y guarda la credencial cifrada del dispositivo en `C:\ProgramData\GastroManagerPrintAgent\agent-queue.json`.
- Registra el servicio de Windows **`GastroManagerPrintAgent`** con inicio automático al encender la PC (`sc.exe create` + recuperación automática ante fallos `sc.exe failure`).
- Inicia el servicio en segundo plano sin que ningún cajero tenga que abrir ventanas negras de consola.

---

## 5. Paso 4: Verificar e Imprimir Página de Prueba

1. Regrese a la pantalla **Config > Impresoras** en GastroManager MX.
2. Verá que el agente `PC Caja Principal` cambia en vivo a estado **`ACTIVO`** y las impresoras muestran su indicador **`ONLINE`**.
3. Haga clic en el botón **Probar** junto a cada impresora.
4. La impresora física imprimirá la **Página de Prueba** con verificación de acentos (`Piña colada`, `Jalapeño`, `Cuenta N.º 1`) y ancho de columnas, y cortará el papel.

---

## 6. Solución Rápida de Problemas (Troubleshooting)

| Síntoma | Causa Probable y Solución |
|---|---|
| La impresora aparece como `OFFLINE` o `ERROR` | Verifique que la impresora tenga papel, la tapa esté bien cerrada y el cable Ethernet o USB esté firme. En impresoras de red, compruebe haciendo `ping <IP>` desde la PC de Caja. |
| No hay agente conectado y urge cobrar | El sistema activa automáticamente el **Respaldo de Impresión del Navegador**: al hacer clic en *Imprimir Ticket*, se abrirá el diálogo de impresión de Chrome/Edge formateado a 80 mm. |
| Se cambió la PC de Caja o se formateó Windows | En **Config > Impresoras**, haga clic en **Revocar** sobre el agente anterior, genere un nuevo código `GM-XXXXXX` y vuelva a ejecutar el comando del Paso 4 en la nueva PC. |
| Para reiniciar o desinstalar el servicio en Windows | En PowerShell (Administrador): `Restart-Service GastroManagerPrintAgent` para reiniciar, o ejecute `apps\print-agent\scripts\uninstall-windows-service.ps1` para desinstalar. |
