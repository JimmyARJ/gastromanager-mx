/**
 * @gastromanager/print
 * Motor puro de renderizado ESC/POS (58 mm / 80 mm) y codificación CP858 sin I/O.
 */

export type AnchoPapelMm = 58 | 80;

export interface RenderResult {
  bytes: Uint8Array;
  previewText: string;
  anchoMm: AnchoPapelMm;
  columnas: number;
}

// ═══════════════════════════════════════════════════════════════════
// 1. TABLA DE CODIFICACIÓN CP858 (Multilingual Latin I + Español)
// ═══════════════════════════════════════════════════════════════════

const UNICODE_TO_CP858: Record<string, number> = {
  á: 0xa0,
  é: 0x82,
  í: 0xa1,
  ó: 0xa2,
  ú: 0xa3,
  Á: 0xb5,
  É: 0x90,
  Í: 0xd6,
  Ó: 0xe0,
  Ú: 0xe9,
  ñ: 0xa4,
  Ñ: 0xa5,
  ü: 0x81,
  Ü: 0x9a,
  '¿': 0xa8,
  '¡': 0xad,
  º: 0xa7,
  ª: 0xa6,
  '°': 0xf8,
  '·': 0xfa,
  '€': 0xd5,
};

const CP858_TO_UNICODE: Record<number, string> = Object.entries(UNICODE_TO_CP858).reduce<
  Record<number, string>
>((acc, [char, byte]) => {
  acc[byte] = char;
  return acc;
}, {});

export function encodeCp858(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const mapped = UNICODE_TO_CP858[ch];
    if (mapped !== undefined) {
      bytes.push(mapped);
      continue;
    }
    const code = text.charCodeAt(i);
    if (code <= 0x7f) {
      bytes.push(code);
    } else {
      // Fallback seguro ASCII para caracteres fuera de CP858
      bytes.push(0x3f); // '?'
    }
  }
  return Uint8Array.from(bytes);
}

export function decodeCp858(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    const mapped = CP858_TO_UNICODE[b];
    if (mapped !== undefined) {
      out += mapped;
    } else if (b === 0x0a || b === 0x0d || (b >= 0x20 && b <= 0x7e)) {
      out += String.fromCharCode(b);
    }
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(' ');
}

// ═══════════════════════════════════════════════════════════════════
// 2. COMANDOS BINARIOS ESC/POS
// ═══════════════════════════════════════════════════════════════════

export const ESCPOS = {
  INIT: Uint8Array.from([0x1b, 0x40]),
  CODEPAGE_CP858: Uint8Array.from([0x1b, 0x74, 0x13]),
  ALIGN_LEFT: Uint8Array.from([0x1b, 0x61, 0x00]),
  ALIGN_CENTER: Uint8Array.from([0x1b, 0x61, 0x01]),
  ALIGN_RIGHT: Uint8Array.from([0x1b, 0x61, 0x02]),
  BOLD_ON: Uint8Array.from([0x1b, 0x45, 0x01]),
  BOLD_OFF: Uint8Array.from([0x1b, 0x45, 0x00]),
  DOUBLE_ON: Uint8Array.from([0x1d, 0x21, 0x11]),
  DOUBLE_HEIGHT_ON: Uint8Array.from([0x1d, 0x21, 0x01]),
  NORMAL_SIZE: Uint8Array.from([0x1d, 0x21, 0x00]),
  INVERT_ON: Uint8Array.from([0x1d, 0x42, 0x01]),
  INVERT_OFF: Uint8Array.from([0x1d, 0x42, 0x00]),
  FEED_3: Uint8Array.from([0x1b, 0x64, 0x03]),
  CUT_FULL: Uint8Array.from([0x1d, 0x56, 0x41, 0x00]),
  CUT_PARTIAL: Uint8Array.from([0x1d, 0x56, 0x42, 0x00]),
  CASH_DRAWER_KICK: Uint8Array.from([0x1b, 0x70, 0x00, 0x19, 0xfa]),
} as const;

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function buildQrCodeBytes(url: string): Uint8Array {
  const dataBytes = encodeCp858(url);
  const storeLen = dataBytes.length + 3;
  const pL = storeLen & 0xff;
  const pH = (storeLen >> 8) & 0xff;

  return concatUint8Arrays([
    ESCPOS.ALIGN_CENTER,
    // Modelo QR 2: GS ( k 4 0 49 65 50 0
    Uint8Array.from([0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00]),
    // Tamaño de módulo 5: GS ( k 3 0 49 67 5
    Uint8Array.from([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x05]),
    // Nivel de corrección M (49): GS ( k 3 0 49 69 49
    Uint8Array.from([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31]),
    // Almacenar datos QR: GS ( k pL pH 49 80 48 <datos>
    Uint8Array.from([0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30]),
    dataBytes,
    // Imprimir QR almacenado: GS ( k 3 0 49 81 48
    Uint8Array.from([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30]),
    ESCPOS.ALIGN_LEFT,
  ]);
}

// ═══════════════════════════════════════════════════════════════════
// 3. UTILIDADES DE FORMATO Y AJUSTE DE LÍNEA (58 MM vs 80 MM)
// ═══════════════════════════════════════════════════════════════════

export function getColumnsForWidth(anchoMm: AnchoPapelMm): number {
  return anchoMm === 58 ? 32 : 48;
}

export function divider(cols: number, char: '-' | '=' = '-'): string {
  return char.repeat(cols);
}

export function centerText(text: string, cols: number): string {
  if (text.length >= cols) return text.slice(0, cols);
  const leftPad = Math.floor((cols - text.length) / 2);
  const rightPad = cols - text.length - leftPad;
  return ' '.repeat(leftPad) + text + ' '.repeat(rightPad);
}

export function wrapText(text: string, maxCols: number, prefix = ''): string[] {
  const effectiveMax = Math.max(8, maxCols - prefix.length);
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [prefix];

  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > effectiveMax) {
      if (current.length > 0) {
        lines.push(prefix + current);
        current = '';
      }
      let remaining = word;
      while (remaining.length > effectiveMax) {
        lines.push(prefix + remaining.slice(0, effectiveMax));
        remaining = remaining.slice(effectiveMax);
      }
      current = remaining;
      continue;
    }

    if (current.length === 0) {
      current = word;
    } else if (current.length + 1 + word.length <= effectiveMax) {
      current += ' ' + word;
    } else {
      lines.push(prefix + current);
      current = word;
    }
  }

  if (current.length > 0) {
    lines.push(prefix + current);
  }

  return lines;
}

export function formatColumns(left: string, right: string, cols: number): string {
  const cleanLeft = left.trimEnd();
  const cleanRight = right.trim();
  const minGap = 1;

  if (cleanLeft.length + minGap + cleanRight.length <= cols) {
    const spaces = cols - cleanLeft.length - cleanRight.length;
    return cleanLeft + ' '.repeat(spaces) + cleanRight;
  }

  const maxLeft = Math.max(4, cols - cleanRight.length - minGap);
  const truncatedLeft = cleanLeft.slice(0, maxLeft);
  const spaces = cols - truncatedLeft.length - cleanRight.length;
  return truncatedLeft + ' '.repeat(Math.max(1, spaces)) + cleanRight;
}

function formatMoneyStr(val: string): string {
  const trimmed = val.trim();
  if (trimmed.startsWith('$')) return trimmed;
  return `$${trimmed}`;
}

// ═══════════════════════════════════════════════════════════════════
// 4. PLANTILLAS ESC/POS
// ═══════════════════════════════════════════════════════════════════

export interface ComandaItemTemplate {
  cantidad: number;
  nombre: string;
  modificadores?: string[];
  notas?: string | null;
}

export interface ComandaTemplateData {
  restaurante: string;
  estacion: string;
  folio: string;
  mesa: string;
  mesero: string;
  ronda: number;
  fechaHora: string;
  anchoMm?: AnchoPapelMm;
  esReimpresion?: boolean;
  items: ComandaItemTemplate[];
}

export function renderComandaCocina(data: ComandaTemplateData): RenderResult {
  const anchoMm: AnchoPapelMm = data.anchoMm ?? 80;
  const cols = getColumnsForWidth(anchoMm);
  const previewLines: string[] = [];
  const byteChunks: Uint8Array[] = [ESCPOS.INIT, ESCPOS.CODEPAGE_CP858];

  previewLines.push(divider(cols, '='));
  byteChunks.push(ESCPOS.ALIGN_CENTER);

  if (data.esReimpresion) {
    previewLines.push(centerText('*** REIMPRESIÓN ***', cols));
    byteChunks.push(
      ESCPOS.INVERT_ON,
      ESCPOS.BOLD_ON,
      encodeCp858('*** REIMPRESIÓN ***\n'),
      ESCPOS.INVERT_OFF,
    );
  } else {
    byteChunks.push(ESCPOS.BOLD_ON);
  }

  const estacionUpper = data.estacion.toUpperCase();
  const rondaLabel = `RONDA #${data.ronda}`;
  previewLines.push(centerText(estacionUpper, cols));
  previewLines.push(centerText(rondaLabel, cols));
  previewLines.push(divider(cols, '='));

  byteChunks.push(
    ESCPOS.DOUBLE_ON,
    encodeCp858(`${estacionUpper}\n`),
    encodeCp858(`${rondaLabel}\n`),
    ESCPOS.NORMAL_SIZE,
    ESCPOS.BOLD_OFF,
    ESCPOS.ALIGN_LEFT,
    encodeCp858(divider(cols, '=') + '\n'),
  );

  const mesaFolioLine = formatColumns(`Mesa: ${data.mesa}`, `Folio: ${data.folio}`, cols);
  const meseroLines = wrapText(`Mesero: ${data.mesero}`, cols);
  const horaLine = `Hora: ${data.fechaHora}`.slice(0, cols);

  previewLines.push(mesaFolioLine);
  previewLines.push(...meseroLines);
  previewLines.push(horaLine);
  previewLines.push(divider(cols, '-'));

  byteChunks.push(
    encodeCp858(mesaFolioLine + '\n'),
    encodeCp858(meseroLines.join('\n') + '\n'),
    encodeCp858(horaLine + '\n'),
    encodeCp858(divider(cols, '-') + '\n'),
  );

  for (const item of data.items) {
    const itemWrapped = wrapText(`${item.cantidad}x ${item.nombre}`, cols);
    previewLines.push(...itemWrapped);

    byteChunks.push(
      ESCPOS.BOLD_ON,
      ESCPOS.DOUBLE_HEIGHT_ON,
      encodeCp858(itemWrapped.join('\n') + '\n'),
      ESCPOS.NORMAL_SIZE,
      ESCPOS.BOLD_OFF,
    );

    const mods = item.modificadores ?? [];
    const hasNotes = Boolean(item.notas && item.notas.trim().length > 0);

    if (mods.length > 0 || hasNotes) {
      byteChunks.push(ESCPOS.BOLD_ON);
      for (const mod of mods) {
        const modLines = wrapText(mod, cols, '   + ');
        previewLines.push(...modLines);
        byteChunks.push(encodeCp858(modLines.join('\n') + '\n'));
      }
      if (hasNotes && item.notas) {
        const notaLines = wrapText(`NOTA: ${item.notas.trim()}`, cols, '   >> ');
        previewLines.push(...notaLines);
        byteChunks.push(
          ESCPOS.INVERT_ON,
          encodeCp858(notaLines.join('\n') + '\n'),
          ESCPOS.INVERT_OFF,
        );
      }
      byteChunks.push(ESCPOS.BOLD_OFF);
    }
  }

  previewLines.push(divider(cols, '='));
  byteChunks.push(
    encodeCp858(divider(cols, '=') + '\n'),
    ESCPOS.FEED_3,
    ESCPOS.CUT_FULL,
  );

  return {
    bytes: concatUint8Arrays(byteChunks),
    previewText: previewLines.join('\n'),
    anchoMm,
    columnas: cols,
  };
}

export interface TicketItemTemplate {
  cantidad: number;
  nombre: string;
  precioUnitario?: string;
  importe: string;
  modificadores?: Array<{ nombre: string; precioExtra?: string }>;
}

export interface TicketPagoTemplate {
  metodoPago: string;
  monto: string;
}

export interface TicketTemplateData {
  restaurante: string;
  direccion?: string;
  rfc?: string;
  folio: string;
  cuentaLabel?: string;
  mesa: string;
  mesero: string;
  fechaHora: string;
  anchoMm?: AnchoPapelMm;
  esReimpresion?: boolean;
  esFolioProvisional?: boolean;
  subtotal: string;
  descuento?: string;
  impuestos: string;
  propina?: string;
  total: string;
  qrFacturacionUrl?: string;
  abrirCajon?: boolean;
  items: TicketItemTemplate[];
  pagos?: TicketPagoTemplate[];
}

export function renderTicketCuenta(data: TicketTemplateData): RenderResult {
  const anchoMm: AnchoPapelMm = data.anchoMm ?? 80;
  const cols = getColumnsForWidth(anchoMm);
  const previewLines: string[] = [];
  const byteChunks: Uint8Array[] = [ESCPOS.INIT, ESCPOS.CODEPAGE_CP858];

  if (data.esReimpresion) {
    const reimpLine = centerText('*** REIMPRESIÓN ***', cols);
    previewLines.push(reimpLine);
    byteChunks.push(
      ESCPOS.ALIGN_CENTER,
      ESCPOS.INVERT_ON,
      ESCPOS.BOLD_ON,
      encodeCp858('*** REIMPRESIÓN ***\n'),
      ESCPOS.BOLD_OFF,
      ESCPOS.INVERT_OFF,
      ESCPOS.ALIGN_LEFT,
    );
  }

  if (data.esFolioProvisional) {
    const provLine = centerText('* FOLIO PROVISIONAL OFFLINE *', cols);
    previewLines.push(provLine);
    byteChunks.push(
      ESCPOS.ALIGN_CENTER,
      ESCPOS.BOLD_ON,
      encodeCp858('* FOLIO PROVISIONAL OFFLINE *\n'),
      ESCPOS.BOLD_OFF,
      ESCPOS.ALIGN_LEFT,
    );
  }

  const restTitle = centerText(data.restaurante.toUpperCase(), cols);
  previewLines.push(restTitle);
  byteChunks.push(
    ESCPOS.ALIGN_CENTER,
    ESCPOS.BOLD_ON,
    encodeCp858(data.restaurante.toUpperCase() + '\n'),
    ESCPOS.BOLD_OFF,
  );

  if (data.direccion) {
    const dirLine = centerText(data.direccion, cols);
    previewLines.push(dirLine);
    byteChunks.push(encodeCp858(data.direccion + '\n'));
  }

  if (data.rfc) {
    const rfcLine = centerText(`RFC: ${data.rfc}`, cols);
    previewLines.push(rfcLine);
    byteChunks.push(encodeCp858(`RFC: ${data.rfc}\n`));
  }

  byteChunks.push(ESCPOS.ALIGN_LEFT);

  previewLines.push(divider(cols, '-'));
  const cuentaLeft = data.cuentaLabel ?? 'Ticket';
  const folioLine = formatColumns(cuentaLeft, `Folio: ${data.folio}`, cols);
  const mesaMeseroLine = formatColumns(`Mesa: ${data.mesa}`, `Mesero: ${data.mesero}`, cols);
  const fechaLine = `Fecha: ${data.fechaHora}`.slice(0, cols);

  previewLines.push(folioLine);
  previewLines.push(mesaMeseroLine);
  previewLines.push(fechaLine);
  previewLines.push(divider(cols, '-'));

  const headerTable = formatColumns('CANT DESCRIPCIÓN', 'IMPORTE', cols);
  previewLines.push(headerTable);
  previewLines.push(divider(cols, '-'));

  byteChunks.push(
    encodeCp858(divider(cols, '-') + '\n'),
    encodeCp858(folioLine + '\n'),
    encodeCp858(mesaMeseroLine + '\n'),
    encodeCp858(fechaLine + '\n'),
    encodeCp858(divider(cols, '-') + '\n'),
    ESCPOS.BOLD_ON,
    encodeCp858(headerTable + '\n'),
    ESCPOS.BOLD_OFF,
    encodeCp858(divider(cols, '-') + '\n'),
  );

  for (const item of data.items) {
    const cantStr = String(item.cantidad).padEnd(5, ' ');
    const leftLabel = `${cantStr}${item.nombre}`;
    const rightImporte = formatMoneyStr(item.importe);
    const row = formatColumns(leftLabel, rightImporte, cols);
    previewLines.push(row);
    byteChunks.push(encodeCp858(row + '\n'));

    for (const mod of item.modificadores ?? []) {
      const modRight =
        mod.precioExtra && mod.precioExtra !== '0.00' && mod.precioExtra !== '0'
          ? `+${formatMoneyStr(mod.precioExtra)}`
          : '';
      const modRow = modRight
        ? formatColumns(`     + ${mod.nombre}`, modRight, cols)
        : `     + ${mod.nombre}`.slice(0, cols);
      previewLines.push(modRow);
      byteChunks.push(encodeCp858(modRow + '\n'));
    }
  }

  previewLines.push(divider(cols, '-'));
  byteChunks.push(encodeCp858(divider(cols, '-') + '\n'));

  const subRow = formatColumns('SUBTOTAL', formatMoneyStr(data.subtotal), cols);
  previewLines.push(subRow);
  byteChunks.push(encodeCp858(subRow + '\n'));

  if (data.descuento && data.descuento !== '0.00' && data.descuento !== '0') {
    const descRow = formatColumns('DESCUENTO', `-${formatMoneyStr(data.descuento)}`, cols);
    previewLines.push(descRow);
    byteChunks.push(encodeCp858(descRow + '\n'));
  }

  const ivaRow = formatColumns('IVA (16%)', formatMoneyStr(data.impuestos), cols);
  previewLines.push(ivaRow);
  byteChunks.push(encodeCp858(ivaRow + '\n'));

  if (data.propina && data.propina !== '0.00' && data.propina !== '0') {
    const propRow = formatColumns('PROPINA', formatMoneyStr(data.propina), cols);
    previewLines.push(propRow);
    byteChunks.push(encodeCp858(propRow + '\n'));
  }

  previewLines.push(divider(cols, '='));
  const totalRow = formatColumns('TOTAL', formatMoneyStr(data.total), cols);
  previewLines.push(totalRow);
  previewLines.push(divider(cols, '='));

  byteChunks.push(
    encodeCp858(divider(cols, '=') + '\n'),
    ESCPOS.BOLD_ON,
    encodeCp858(totalRow + '\n'),
    ESCPOS.BOLD_OFF,
    encodeCp858(divider(cols, '=') + '\n'),
  );

  for (const pago of data.pagos ?? []) {
    const pRow = formatColumns(
      `PAGO (${pago.metodoPago.toUpperCase()})`,
      formatMoneyStr(pago.monto),
      cols,
    );
    previewLines.push(pRow);
    byteChunks.push(encodeCp858(pRow + '\n'));
  }

  if (data.qrFacturacionUrl) {
    previewLines.push(divider(cols, '-'));
    const qrTitle = centerText('[ QR FACTURACIÓN / VERIFICACIÓN ]', cols);
    previewLines.push(qrTitle);

    const urlChunks: string[] = [];
    let rem = data.qrFacturacionUrl;
    while (rem.length > cols) {
      urlChunks.push(rem.slice(0, cols));
      rem = rem.slice(cols);
    }
    if (rem.length > 0) urlChunks.push(rem);
    previewLines.push(...urlChunks);

    byteChunks.push(
      encodeCp858(divider(cols, '-') + '\n'),
      encodeCp858(qrTitle + '\n'),
      buildQrCodeBytes(data.qrFacturacionUrl),
      encodeCp858(urlChunks.join('\n') + '\n'),
    );
  }

  previewLines.push(divider(cols, '-'));
  const footer1 = centerText('*** GRACIAS POR SU VISITA ***', cols);
  const footer2 = centerText('ESTE NO ES UN COMPROBANTE FISCAL', cols);
  previewLines.push(footer1);
  previewLines.push(footer2);

  byteChunks.push(
    encodeCp858(divider(cols, '-') + '\n'),
    encodeCp858(footer1 + '\n'),
    encodeCp858(footer2 + '\n'),
    ESCPOS.FEED_3,
    ESCPOS.CUT_FULL,
  );

  if (data.abrirCajon) {
    byteChunks.push(ESCPOS.CASH_DRAWER_KICK);
  }

  return {
    bytes: concatUint8Arrays(byteChunks),
    previewText: previewLines.join('\n'),
    anchoMm,
    columnas: cols,
  };
}

export interface CorteZTemplateData {
  restaurante: string;
  turnoId: number;
  responsable: string;
  fechaApertura: string;
  fechaCierre: string;
  anchoMm?: AnchoPapelMm;
  esReimpresion?: boolean;
  apertura: string;
  ventasEfectivo: string;
  ventasOtros: string;
  ingresos: string;
  retiros: string;
  esperado: string;
  fisico: string;
  diferencia: string;
}

export function renderCorteZ(data: CorteZTemplateData): RenderResult {
  const anchoMm: AnchoPapelMm = data.anchoMm ?? 80;
  const cols = getColumnsForWidth(anchoMm);
  const previewLines: string[] = [];
  const byteChunks: Uint8Array[] = [ESCPOS.INIT, ESCPOS.CODEPAGE_CP858];

  previewLines.push(divider(cols, '='));
  if (data.esReimpresion) {
    const reimp = centerText('*** REIMPRESIÓN ***', cols);
    previewLines.push(reimp);
    byteChunks.push(
      ESCPOS.ALIGN_CENTER,
      ESCPOS.INVERT_ON,
      encodeCp858('*** REIMPRESIÓN ***\n'),
      ESCPOS.INVERT_OFF,
      ESCPOS.ALIGN_LEFT,
    );
  }

  const title = centerText('CORTE DE CAJA (Z)', cols);
  const sub = centerText(`${data.restaurante} - Turno #${data.turnoId}`, cols);
  previewLines.push(title);
  previewLines.push(sub);
  previewLines.push(divider(cols, '='));

  const bodyRows = [
    formatColumns('Responsable:', data.responsable, cols),
    formatColumns('Apertura:', data.fechaApertura, cols),
    formatColumns('Cierre:', data.fechaCierre, cols),
    divider(cols, '-'),
    formatColumns('Fondo Inicial:', formatMoneyStr(data.apertura), cols),
    formatColumns('(+) Ventas Efectivo:', formatMoneyStr(data.ventasEfectivo), cols),
    formatColumns('(+) Entradas Caja:', formatMoneyStr(data.ingresos), cols),
    formatColumns('(-) Salidas Caja:', formatMoneyStr(data.retiros), cols),
    divider(cols, '-'),
    formatColumns('EFECTIVO ESPERADO:', formatMoneyStr(data.esperado), cols),
    formatColumns('EFECTIVO CONTADO:', formatMoneyStr(data.fisico), cols),
    formatColumns('DIFERENCIA:', formatMoneyStr(data.diferencia), cols),
    divider(cols, '-'),
    formatColumns('Ventas Tarjeta/Transf:', formatMoneyStr(data.ventasOtros), cols),
    divider(cols, '='),
    centerText('Firma Responsable / Gerente', cols),
  ];

  previewLines.push(...bodyRows);

  byteChunks.push(
    ESCPOS.BOLD_ON,
    encodeCp858(title + '\n'),
    ESCPOS.BOLD_OFF,
    encodeCp858(sub + '\n'),
    encodeCp858(divider(cols, '=') + '\n'),
    encodeCp858(bodyRows.join('\n') + '\n'),
    ESCPOS.FEED_3,
    ESCPOS.CUT_FULL,
  );

  return {
    bytes: concatUint8Arrays(byteChunks),
    previewText: previewLines.join('\n'),
    anchoMm,
    columnas: cols,
  };
}

export interface PruebaTemplateData {
  restaurante: string;
  impresoraNombre: string;
  tipo: string;
  conexion: string;
  ipAddress?: string | null;
  puerto?: number | null;
  anchoMm?: AnchoPapelMm;
  fechaHora: string;
}

export function renderPaginaPrueba(data: PruebaTemplateData): RenderResult {
  const anchoMm: AnchoPapelMm = data.anchoMm ?? 80;
  const cols = getColumnsForWidth(anchoMm);
  const ruler = '1234567890'.repeat(5).slice(0, cols);

  const lines = [
    divider(cols, '='),
    centerText('PRUEBA DE IMPRESORA ESC/POS', cols),
    centerText(data.restaurante, cols),
    divider(cols, '='),
    formatColumns('Impresora:', data.impresoraNombre, cols),
    formatColumns('Estación:', data.tipo.toUpperCase(), cols),
    formatColumns(
      'Conexión:',
      data.ipAddress ? `${data.conexion} (${data.ipAddress}:${data.puerto ?? 9100})` : data.conexion,
      cols,
    ),
    formatColumns('Ancho Papel:', `${anchoMm} mm (${cols} cols)`, cols),
    formatColumns('Fecha:', data.fechaHora, cols),
    divider(cols, '-'),
    'Regla de columnas:',
    ruler,
    divider(cols, '-'),
    'Prueba CP858 (Español / México):',
    '  * Piña colada',
    '  * Jalapeño',
    '  * Cuenta N.º 1',
    '  * ¡Árbol, Éxito, Ídolo, Órdenes, Útil!',
    divider(cols, '='),
  ];

  const previewText = lines.join('\n');
  const bytes = concatUint8Arrays([
    ESCPOS.INIT,
    ESCPOS.CODEPAGE_CP858,
    encodeCp858(previewText + '\n'),
    ESCPOS.FEED_3,
    ESCPOS.CUT_FULL,
  ]);

  return {
    bytes,
    previewText,
    anchoMm,
    columnas: cols,
  };
}

export function renderAperturaCajon(): RenderResult {
  return {
    bytes: concatUint8Arrays([ESCPOS.INIT, ESCPOS.CASH_DRAWER_KICK]),
    previewText: '[APERTURA DE CAJÓN DE DINERO]',
    anchoMm: 80,
    columnas: 48,
  };
}
