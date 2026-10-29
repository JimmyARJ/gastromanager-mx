/**
 * Spike de Impresión ESC/POS sobre TCP (Puerto 9100)
 * Simula impresora térmica de red y cliente TCP para validar Arquitectura A.
 */
const net = require('net');

const PORT = 9100;
const HOST = '127.0.0.1';

// 1. Simulación de Impresora Térmica de Red (Servidor TCP 9100)
const server = net.createServer((socket) => {
  const receivedChunks = [];

  socket.on('data', (data) => {
    receivedChunks.push(data);
  });

  socket.on('end', () => {
    const fullBuffer = Buffer.concat(receivedChunks);
    const parsedText = fullBuffer.toString('latin1'); // Decodificación estándar POS

    console.log(`[SIMULADOR ESC/POS] Bytes recibidos: ${fullBuffer.length}`);
    console.log(`[SIMULADOR ESC/POS] Contiene comando INIT (1B 40): ${fullBuffer.includes(Buffer.from([0x1B, 0x40]))}`);
    console.log(`[SIMULADOR ESC/POS] Contiene comando CUT (1D 56): ${fullBuffer.includes(Buffer.from([0x1D, 0x56]))}`);
    console.log(`[SIMULADOR ESC/POS] Texto extraído:\n---\n${parsedText.replace(/[\x00-\x1F\x7F-\x9F]/g, ' ')}\n---`);

    server.close(() => {
      console.log('[SIMULADOR ESC/POS] Servidor cerrado con éxito.');
      process.exit(0);
    });
  });

  socket.on('error', (err) => {
    console.error('[SIMULADOR ESC/POS] Error en socket:', err.message);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`[SIMULADOR ESC/POS] Escuchando en ${HOST}:${PORT}...`);

  // 2. Cliente del Agente Local enviando Comanda en formato ESC/POS
  const client = new net.Socket();

  client.connect(PORT, HOST, () => {
    console.log('[AGENTE LOCAL] Conectado a la impresora simulada.');

    // Construcción de comandos binarios ESC/POS
    const ESC = 0x1B;
    const GS = 0x1D;

    const buffer = Buffer.concat([
      Buffer.from([ESC, 0x40]), // Init printer
      Buffer.from([ESC, 0x61, 0x01]), // Centrado
      Buffer.from([GS, 0x21, 0x11]), // Doble alto + doble ancho
      Buffer.from('*** COMANDA COCINA ***\n', 'latin1'),
      Buffer.from([GS, 0x21, 0x00]), // Tamaño normal
      Buffer.from([ESC, 0x61, 0x00]), // Alineación izquierda
      Buffer.from('--------------------------------\n', 'latin1'),
      Buffer.from('Mesa: M-04   | Ronda: #2\n', 'latin1'),
      Buffer.from('Mesero: Pedro Martinez\n', 'latin1'),
      Buffer.from('Hora: ' + new Date().toLocaleTimeString('es-MX') + '\n', 'latin1'),
      Buffer.from('--------------------------------\n', 'latin1'),
      Buffer.from([ESC, 0x45, 0x01]), // Negrita ON
      Buffer.from('2x Tacos al Pastor\n', 'latin1'),
      Buffer.from([ESC, 0x45, 0x00]), // Negrita OFF
      Buffer.from('   * Sin cebolla, con salsa verde\n', 'latin1'),
      Buffer.from([ESC, 0x45, 0x01]), // Negrita ON
      Buffer.from('1x Gringa de Asada\n', 'latin1'),
      Buffer.from([ESC, 0x45, 0x00]), // Negrita OFF
      Buffer.from('   * Bien dorada la tortilla\n', 'latin1'),
      Buffer.from('--------------------------------\n', 'latin1'),
      Buffer.from([ESC, 0x64, 0x03]), // Feed 3 líneas
      Buffer.from([GS, 0x56, 0x41, 0x00]), // Corte total de papel
    ]);

    client.write(buffer, () => {
      console.log('[AGENTE LOCAL] Bytes de comanda enviados. Cerrando conexión.');
      client.end();
    });
  });

  client.on('error', (err) => {
    console.error('[AGENTE LOCAL] Error enviando comanda:', err.message);
    process.exit(1);
  });
});
