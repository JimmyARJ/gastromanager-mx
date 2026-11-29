const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT_DIR = path.resolve(__dirname, '..');

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = makeCrcTable();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildDocxZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawBuf = Buffer.from(entry.content, 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf);
    const sum = crc32(rawBuf);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x597a, 12);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(compBuf.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, compBuf);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x597a, 14);
    central.writeUInt32LE(sum, 16);
    central.writeUInt32LE(compBuf.length, 20);
    central.writeUInt32LE(rawBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);

    offset += 30 + nameBuf.length + compBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function xmlEsc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseArgs(argv) {
  const opts = {
    equipo: '[Equipo]',
    repo: 'https://github.com/JimmyARJ/gastromanager-mx',
    fecha: new Date().toISOString().slice(0, 10),
  };
  for (const arg of argv.slice(2)) {
    if (arg.startsWith('--equipo=')) opts.equipo = arg.slice('--equipo='.length).trim();
    if (arg.startsWith('--repo=')) opts.repo = arg.slice('--repo='.length).trim();
    if (arg.startsWith('--fecha=')) opts.fecha = arg.slice('--fecha='.length).trim();
  }
  return opts;
}

function wRun(text, opts = {}) {
  const rPr = [];
  const font = opts.code ? 'Consolas' : 'Segoe UI';
  rPr.push(`<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>`);
  if (opts.bold) rPr.push('<w:b/>');
  if (opts.italic) rPr.push('<w:i/>');
  if (opts.underline) rPr.push('<w:u w:val="single"/>');
  if (opts.color) rPr.push(`<w:color w:val="${opts.color}"/>`);
  if (opts.sz) rPr.push(`<w:sz w:val="${opts.sz}"/><w:szCs w:val="${opts.sz}"/>`);
  if (opts.shd) rPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shd}"/>`);
  return `<w:r><w:rPr>${rPr.join('')}</w:rPr><w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
}

function renderInlineRuns(raw, ctx, baseOpts = {}) {
  const brChunks = raw.split(/(<br\s*\/?>)/gi);
  const runs = [];
  for (const chunk of brChunks) {
    if (/^<br\s*\/?>$/i.test(chunk)) {
      runs.push('<w:r><w:br/></w:r>');
      continue;
    }
    appendTokenizedRuns(chunk, ctx, baseOpts, runs);
  }
  return runs.join('');
}

function appendTokenizedRuns(text, ctx, baseOpts, runs) {
  const tokenRe =
    /(\[([^\]]+)\]\((https?:\/\/[^)]+)\)|https?:\/\/[^\s)]+|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|(?<=^|[\s(])_([^_]+)_(?=[\s).,;:!?]|$))/g;
  let last = 0;
  let m;
  while ((m = tokenRe.exec(text)) !== null) {
    if (m.index > last) {
      runs.push(wRun(text.slice(last, m.index), baseOpts));
    }
    runs.push(formatMatchedToken(m, ctx, baseOpts));
    last = tokenRe.lastIndex;
  }
  if (last < text.length) {
    runs.push(wRun(text.slice(last), baseOpts));
  }
}

function formatMatchedToken(m, ctx, baseOpts) {
  if (m[2] && m[3]) {
    const rId = ctx.addLink(m[3]);
    return `<w:hyperlink r:id="${rId}">${wRun(m[2], { ...baseOpts, color: baseOpts.inHeader ? '93C5FD' : '1D4ED8', underline: true, bold: true })}</w:hyperlink>`;
  }
  if (m[0].startsWith('http')) {
    const rId = ctx.addLink(m[0]);
    return `<w:hyperlink r:id="${rId}">${wRun(m[0], { ...baseOpts, color: baseOpts.inHeader ? '93C5FD' : '1D4ED8', underline: true, bold: true })}</w:hyperlink>`;
  }
  if (m[4] !== undefined) {
    return wRun(m[4], {
      ...baseOpts,
      code: true,
      sz: baseOpts.sz ? baseOpts.sz - 2 : 17,
      shd: baseOpts.inHeader ? '1E293B' : 'F1F5F9',
      color: baseOpts.inHeader ? 'F8FAFC' : baseOpts.color || '0F172A',
    });
  }
  if (m[5] !== undefined) return wRun(m[5], { ...baseOpts, bold: true });
  const italicText = m[6] !== undefined ? m[6] : m[7];
  return wRun(italicText, { ...baseOpts, italic: true });
}

function wPara(innerRunsXml, pOpts = {}) {
  const pPr = [];
  if (pOpts.style) pPr.push(`<w:pStyle w:val="${pOpts.style}"/>`);
  if (pOpts.pageBreakBefore) pPr.push('<w:pageBreakBefore/>');
  if (pOpts.keepNext) pPr.push('<w:keepNext/>');
  if (pOpts.shd) pPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${pOpts.shd}"/>`);
  if (pOpts.pBdr) pPr.push(`<w:pBdr>${pOpts.pBdr}</w:pBdr>`);
  if (pOpts.indLeft) pPr.push(`<w:ind w:left="${pOpts.indLeft}"/>`);
  const before = pOpts.before ?? 80;
  const after = pOpts.after ?? 100;
  const line = pOpts.line ?? 276;
  pPr.push(
    `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>`,
  );
  return `<w:p><w:pPr>${pPr.join('')}</w:pPr>${innerRunsXml}</w:p>`;
}

function buildWordTable(rowsCellsRuns, colCount) {
  const colWidthPct = Math.floor(5000 / Math.max(colCount, 1));
  const tblBorders = [
    '<w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>',
    '<w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>',
    '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>',
    '<w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>',
    '<w:insideH w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>',
    '<w:insideV w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>',
  ].join('');

  const tblPr =
    `<w:tblPr><w:tblW w:w="5000" w:type="pct"/>` +
    `<w:tblBorders>${tblBorders}</w:tblBorders>` +
    `<w:tblCellMar><w:top w:w="90" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar>` +
    `</w:tblPr>`;

  const trXml = rowsCellsRuns
    .map((row, rIdx) => {
      const isHead = rIdx === 0;
      const fill = isHead ? '0F172A' : rIdx % 2 === 0 ? 'F8FAFC' : 'FFFFFF';
      const trPr = isHead
        ? '<w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>'
        : '<w:trPr><w:cantSplit/></w:trPr>';
      const cells = row
        .map(
          (cellRuns) =>
            `<w:tc><w:tcPr><w:tcW w:w="${colWidthPct}" w:type="pct"/><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/></w:tcPr>` +
            `${wPara(cellRuns, { before: 20, after: 20, line: 250 })}</w:tc>`,
        )
        .join('');
      return `<w:tr>${trPr}${cells}</w:tr>`;
    })
    .join('');

  return `<w:tbl>${tblPr}${trXml}</w:tbl>${wPara('', { before: 20, after: 60 })}`;
}

function convertMarkdownTable(tableLines, ctx) {
  const parsed = tableLines
    .filter((l) => !/^\s*\|[\s|:-]+\|\s*$/.test(l))
    .map((l) =>
      l
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim()),
    );
  if (parsed.length === 0) return '';
  const cols = parsed[0].length;
  const rowsRuns = parsed.map((row, rIdx) => {
    const isHead = rIdx === 0;
    return row.map((cell) =>
      renderInlineRuns(cell, ctx, {
        sz: 18,
        bold: isHead,
        color: isHead ? 'FFFFFF' : '1E293B',
        inHeader: isHead,
      }),
    );
  });
  return buildWordTable(rowsRuns, cols);
}

function convertMarkdownSection(md, tag, ctx) {
  const lines = md
    .replace(/\r\n/g, '\n')
    .replace(/https:\/\/github\.com\/(?:jimmy|JimmyARJ)\/gastromanager-mx/g, ctx.repo)
    .split('\n');
  const blocks = [
    wPara(wRun(tag.toUpperCase(), { bold: true, color: '2563EB', sz: 18 }), {
      pageBreakBefore: true,
      keepNext: true,
      before: 0,
      after: 40,
    }),
  ];

  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('```')) {
      i = consumeCodeBlock(lines, i, blocks);
      continue;
    }
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tbl = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tbl.push(lines[i]);
        i++;
      }
      blocks.push(convertMarkdownTable(tbl, ctx));
      continue;
    }
    i = consumeSingleLine(lines, i, ctx, blocks);
  }
  return blocks.join('');
}

function consumeCodeBlock(lines, startIdx, blocks) {
  let i = startIdx + 1;
  const codeRuns = [];
  while (i < lines.length && !lines[i].trim().startsWith('```')) {
    if (codeRuns.length > 0) codeRuns.push('<w:r><w:br/></w:r>');
    codeRuns.push(wRun(lines[i], { code: true, sz: 17, color: 'F8FAFC' }));
    i++;
  }
  blocks.push(
    wPara(codeRuns.join(''), {
      shd: '0F172A',
      before: 80,
      after: 120,
      line: 250,
      pBdr: '<w:top w:val="single" w:sz="24" w:space="6" w:color="0F172A"/><w:left w:val="single" w:sz="24" w:space="8" w:color="0F172A"/><w:bottom w:val="single" w:sz="24" w:space="6" w:color="0F172A"/><w:right w:val="single" w:sz="24" w:space="8" w:color="0F172A"/>',
    }),
  );
  return i + 1;
}

function consumeSingleLine(lines, idx, ctx, blocks) {
  const trimmed = lines[idx].trim();
  if (!trimmed) return idx + 1;
  if (/^---+$/.test(trimmed)) {
    blocks.push(
      wPara('', {
        before: 60,
        after: 80,
        pBdr: '<w:bottom w:val="single" w:sz="6" w:space="1" w:color="E2E8F0"/>',
      }),
    );
    return idx + 1;
  }
  const hMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
  if (hMatch) {
    blocks.push(renderHeading(hMatch[1].length, hMatch[2], ctx));
    return idx + 1;
  }
  if (trimmed.startsWith('>')) {
    blocks.push(
      wPara(renderInlineRuns(trimmed.replace(/^>\s*/, ''), ctx, { sz: 19, color: '1E3A8A' }), {
        shd: 'EFF6FF',
        before: 80,
        after: 120,
        pBdr: '<w:left w:val="single" w:sz="24" w:space="10" w:color="3B82F6"/>',
      }),
    );
    return idx + 1;
  }
  const bullet = /^[-*]\s+(.+)$/.exec(trimmed);
  if (bullet) {
    blocks.push(
      wPara(
        wRun('•  ', { bold: true, color: '2563EB', sz: 20 }) +
          renderInlineRuns(bullet[1], ctx, { sz: 20, color: '1E293B' }),
        { indLeft: 360, before: 40, after: 60 },
      ),
    );
    return idx + 1;
  }
  const ordered = /^(\d+\.)\s+(.+)$/.exec(trimmed);
  if (ordered) {
    blocks.push(
      wPara(
        wRun(`${ordered[1]} `, { bold: true, color: '0F172A', sz: 20 }) +
          renderInlineRuns(ordered[2], ctx, { sz: 20, color: '1E293B' }),
        { indLeft: 360, before: 40, after: 60 },
      ),
    );
    return idx + 1;
  }
  blocks.push(wPara(renderInlineRuns(trimmed, ctx, { sz: 20, color: '1E293B' })));
  return idx + 1;
}

function renderHeading(level, rawTitle, ctx) {
  if (level === 1) {
    return wPara(renderInlineRuns(rawTitle, ctx, { bold: true, sz: 30, color: '0F172A' }), {
      style: 'Heading1',
      keepNext: true,
      before: 40,
      after: 140,
      pBdr: '<w:bottom w:val="single" w:sz="12" w:space="4" w:color="CBD5E1"/>',
    });
  }
  if (level === 2) {
    return wPara(renderInlineRuns(rawTitle, ctx, { bold: true, sz: 24, color: '0F172A' }), {
      style: 'Heading2',
      keepNext: true,
      before: 180,
      after: 80,
    });
  }
  return wPara(renderInlineRuns(rawTitle, ctx, { bold: true, sz: 21, color: '334155' }), {
    style: 'Heading3',
    keepNext: true,
    before: 140,
    after: 60,
  });
}

function buildCoverAndTocXml(opts, ctx) {
  const rIdRepo = ctx.addLink(opts.repo);
  const metaRows = [
    [
      wRun('Asignatura', { bold: true, color: 'FFFFFF', sz: 19 }),
      wRun('Introducción al desarrollo de proyectos con calidad (IL370)', {
        color: '1E293B',
        sz: 19,
      }),
    ],
    [
      wRun('Equipo / Autor', { bold: true, color: 'FFFFFF', sz: 19 }),
      wRun(opts.equipo, { bold: true, color: '0F172A', sz: 19 }),
    ],
    [
      wRun('Estándares Aplicados', { bold: true, color: 'FFFFFF', sz: 19 }),
      wRun(
        'ISO/IEC 25010, IEEE Std 730-2014, ISO/IEC 33000 / 33020 (controles preparados frente a SOC 2 / ISO 27001)',
        { color: '1E293B', sz: 19 },
      ),
    ],
    [
      wRun('Estado de Verificación', { bold: true, color: 'FFFFFF', sz: 19 }),
      wRun(
        '0 errores TS/ESLint · 23/23 suites unitarias · 6/6 suites E2E con RLS · 18/18 módulos críticos >= 80% cobertura',
        { color: '1E293B', sz: 19 },
      ),
    ],
    [
      wRun('Fecha de Entrega', { bold: true, color: 'FFFFFF', sz: 19 }),
      wRun(opts.fecha, { color: '1E293B', sz: 19 }),
    ],
  ];

  const metaTable = metaRows
    .map(
      ([left, right]) =>
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        `<w:tc><w:tcPr><w:tcW w:w="1700" w:type="pct"/><w:shd w:val="clear" w:color="auto" w:fill="0F172A"/></w:tcPr>${wPara(left, { before: 40, after: 40 })}</w:tc>` +
        `<w:tc><w:tcPr><w:tcW w:w="3300" w:type="pct"/><w:shd w:val="clear" w:color="auto" w:fill="FFFFFF"/></w:tcPr>${wPara(right, { before: 40, after: 40 })}</w:tc>` +
        `</w:tr>`,
    )
    .join('');

  const tocItems = [
    '1. Ficha Técnica del Proyecto y Enlace al Repositorio Funcional (Arquitectura Monorepo y Alcance)',
    '2. Evaluación de Calidad ISO/IEC 25010 (4 Características Prioritarias, Justificación Restaurantera y KPIs)',
    '3. Plan de Aseguramiento de Calidad (IEEE 730) y Capacidad de Procesos (ISO/IEC 33000)',
    '4. Reporte de Análisis Estático, Complejidad Ciclomática y Cobertura de Pruebas',
    '5. Rúbrica de Evaluación de Calidad (Matriz 4 Criterios × 3 Niveles Observables)',
    '6. Guía de Usuario Completa — GastroManager MX (Acceso, Roles, Caja Ciega, Comandero, KDS, Modo Offline, Inventario y CFDI 4.0)',
  ];

  return [
    wPara(
      wRun('  UNIVERSIDAD DEL NORESTE (UNE) · CLAVE IL370  ', {
        bold: true,
        color: 'FFFFFF',
        sz: 18,
        shd: '0F172A',
      }),
      { before: 240, after: 180 },
    ),
    wPara(wRun('GastroManager MX', { bold: true, color: '0F172A', sz: 52 }), {
      before: 60,
      after: 120,
    }),
    wPara(
      wRun(
        'Plataforma SaaS Multi-Tenant de Operación Restaurantera con Aseguramiento de Calidad de Software, Seguridad Verificada y Guía de Usuario',
        { color: '334155', sz: 25 },
      ),
      { before: 40, after: 260 },
    ),
    wPara(
      wRun('URL del Repositorio Funcional (GitHub):', { bold: true, color: '0F172A', sz: 20 }) +
        '<w:r><w:br/></w:r>' +
        `<w:hyperlink r:id="${rIdRepo}">${wRun(opts.repo, { bold: true, underline: true, color: '1D4ED8', sz: 21 })}</w:hyperlink>` +
        '<w:r><w:br/></w:r>' +
        wRun(
          'Incluye código fuente completo (monorepo NestJS + Next.js + Prisma + ESC/POS), suite automatizada de pruebas unitarias/E2E, pipeline CI y manuales operativos.',
          { color: '475569', sz: 18 },
        ),
      {
        shd: 'F1F5F9',
        before: 120,
        after: 900,
        pBdr: '<w:left w:val="single" w:sz="24" w:space="12" w:color="2563EB"/>',
      },
    ),
    `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/></w:tblBorders><w:tblCellMar><w:top w:w="100" w:type="dxa"/><w:left w:w="140" w:type="dxa"/><w:bottom w:w="100" w:type="dxa"/><w:right w:w="140" w:type="dxa"/></w:tblCellMar></w:tblPr>${metaTable}</w:tbl>`,
    renderHeading(1, 'Índice General del Entregable', ctx).replace(
      '<w:pPr>',
      '<w:pPr><w:pageBreakBefore/>',
    ),
    ...tocItems.map((item) =>
      wPara(wRun(item, { sz: 21, color: '1E293B', bold: true }), {
        indLeft: 240,
        before: 80,
        after: 100,
      }),
    ),
  ].join('');
}

function buildStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:cs="Segoe UI"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:color w:val="1E293B"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:outlineLvl w:val="0"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:outlineLvl w:val="1"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:outlineLvl w:val="2"/></w:style>
</w:styles>`;
}

function buildPackageEntries(bodyXml, links) {
  const linkRels = links
    .map(
      (l) =>
        `<Relationship Id="${l.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xmlEsc(l.url)}" TargetMode="External"/>`,
    )
    .join('');

  return [
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    },
    {
      name: 'word/_rels/document.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  ${linkRels}
</Relationships>`,
    },
    { name: 'word/styles.xml', content: buildStylesXml() },
    {
      name: 'word/document.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyXml}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1000" w:right="950" w:bottom="1000" w:left="950" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`,
    },
  ];
}

function main() {
  const opts = parseArgs(process.argv);
  const links = [];
  const ctx = {
    repo: opts.repo,
    addLink(url) {
      const id = `rIdLink${links.length + 1}`;
      links.push({ id, url });
      return id;
    },
  };

  const sources = [
    { tag: 'Sección 1 · Ficha Técnica y Repositorio', file: 'docs/academico/FICHA-PROYECTO.md' },
    { tag: 'Sección 2 · Estándar ISO/IEC 25010', file: 'docs/academico/ISO25010-PRIORITARIAS.md' },
    { tag: 'Sección 3 · IEEE 730 e ISO/IEC 33000', file: 'docs/academico/PLAN-SQA-RESUMEN.md' },
    {
      tag: 'Sección 4 · Análisis Estático y Cobertura',
      file: 'docs/academico/REPORTE-ANALISIS-ESTATICO.md',
    },
    { tag: 'Sección 5 · Rúbrica Observable', file: 'docs/academico/RUBRICA-CALIDAD.md' },
    { tag: 'Sección 6 · Manual Operativo', file: 'docs/GUIA-DE-USUARIO.md' },
  ];

  const coverTocXml = buildCoverAndTocXml(opts, ctx);
  const sectionsXml = sources
    .map((s) => {
      const md = fs.readFileSync(path.join(ROOT_DIR, s.file), 'utf8');
      return convertMarkdownSection(md, s.tag, ctx);
    })
    .join('');

  const safeTeam = opts.equipo.replace(/[<>:"/\\|?*]/g, '_');
  const outDocx = path.join(ROOT_DIR, 'docs', 'academico', `ProyectoFinal_${safeTeam}_IL370.docx`);
  const zipBuf = buildDocxZip(buildPackageEntries(coverTocXml + sectionsXml, links));
  fs.writeFileSync(outDocx, zipBuf);
  console.log(`[IL370] DOCX generado exitosamente: ${outDocx} (${zipBuf.length} bytes)`);
}

main();
