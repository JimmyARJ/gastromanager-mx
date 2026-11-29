const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');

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

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatInline(raw) {
  const parts = raw.split(/(<br\s*\/?>)/gi);
  return parts
    .map((chunk) => {
      if (/^<br\s*\/?>$/i.test(chunk)) return '<br/>';
      let s = escapeHtml(chunk);
      s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
      s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
      s = s.replace(/(^|[\s(])_([^_]+)_(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
      s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2">$1</a>');
      s = s.replace(/(^|\s)(https?:\/\/[^\s<]+)/g, '$1<a href="$2">$2</a>');
      return s;
    })
    .join('');
}

function renderTable(tableLines) {
  const rows = tableLines
    .filter((l) => !/^\s*\|[\s|:-]+\|\s*$/.test(l))
    .map((l) =>
      l
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => formatInline(c.trim())),
    );
  if (rows.length === 0) return '';
  const head = `<thead><tr>${rows[0].map((c) => `<th>${c}</th>`).join('')}</tr></thead>`;
  const bodyRows = rows
    .slice(1)
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('');
  return `<table>${head}<tbody>${bodyRows}</tbody></table>`;
}

function markdownToHtml(md, repoUrl) {
  const normalized = md
    .replace(/\r\n/g, '\n')
    .replace(/https:\/\/github\.com\/(?:jimmy|JimmyARJ)\/gastromanager-mx/g, repoUrl);
  const lines = normalized.split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(escapeHtml(lines[i]));
        i++;
      }
      out.push(`<pre><code>${codeLines.join('\n')}</code></pre>`);
      i++;
      continue;
    }
    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      const tbl = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tbl.push(lines[i]);
        i++;
      }
      out.push(renderTable(tbl));
      continue;
    }
    i = appendBlockElement(lines, i, out);
  }
  return out.join('\n');
}

function appendBlockElement(lines, idx, out) {
  const line = lines[idx];
  const trimmed = line.trim();
  if (!trimmed) return idx + 1;
  if (/^---+$/.test(trimmed)) {
    out.push('<hr/>');
    return idx + 1;
  }
  const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
  if (headingMatch) {
    const lvl = Math.min(headingMatch[1].length + 1, 4);
    out.push(`<h${lvl}>${formatInline(headingMatch[2])}</h${lvl}>`);
    return idx + 1;
  }
  if (trimmed.startsWith('>')) {
    out.push(`<blockquote>${formatInline(trimmed.replace(/^>\s*/, ''))}</blockquote>`);
    return idx + 1;
  }
  if (/^[-*]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
    return collectList(lines, idx, out);
  }
  out.push(`<p>${formatInline(trimmed)}</p>`);
  return idx + 1;
}

function collectList(lines, startIdx, out) {
  const ordered = /^\d+\.\s+/.test(lines[startIdx].trim());
  const tag = ordered ? 'ol' : 'ul';
  const items = [];
  let i = startIdx;
  while (i < lines.length) {
    const t = lines[i].trim();
    const match = ordered ? /^\d+\.\s+(.+)$/.exec(t) : /^[-*]\s+(.+)$/.exec(t);
    if (!match) break;
    items.push(`<li>${formatInline(match[1])}</li>`);
    i++;
  }
  out.push(`<${tag}>${items.join('')}</${tag}>`);
  return i;
}

function buildStyles() {
  return `
    @page { size: letter; margin: 16mm 15mm 18mm 15mm; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; font-size: 9.8pt; line-height: 1.45; margin: 0; }
    .cover { min-height: 235mm; display: flex; flex-direction: column; justify-content: space-between; border: 2px solid #0f172a; padding: 20mm 16mm; box-sizing: border-box; page-break-after: always; }
    .badge { display: inline-block; background: #0f172a; color: #fff; font-size: 8.5pt; font-weight: 700; padding: 4px 10px; border-radius: 4px; letter-spacing: 0.6px; text-transform: uppercase; }
    .cover h1 { font-size: 24pt; color: #0f172a; margin: 14px 0 8px 0; line-height: 1.15; }
    .cover .subtitle { font-size: 12.5pt; color: #334155; margin-bottom: 18px; }
    .repo-box { background: #f1f5f9; border-left: 4px solid #2563eb; padding: 12px 14px; border-radius: 4px; margin: 14px 0; }
    .repo-box a { color: #1d4ed8; font-weight: 700; word-break: break-all; text-decoration: none; }
    .toc { page-break-after: always; }
    .toc ol { line-height: 1.9; font-size: 10.5pt; }
    .section { page-break-before: always; }
    .sec-tag { font-size: 8.5pt; font-weight: 700; color: #2563eb; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 2px; }
    h2 { font-size: 15pt; color: #0f172a; border-bottom: 2px solid #cbd5e1; padding-bottom: 4px; margin-top: 4px; }
    h3 { font-size: 11.5pt; color: #1e293b; margin-top: 14px; margin-bottom: 6px; }
    h4 { font-size: 10.2pt; color: #334155; margin-top: 10px; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0 14px 0; font-size: 8.5pt; }
    th { background: #0f172a; color: #ffffff; text-align: left; padding: 6px 7px; border: 1px solid #334155; }
    th code { background: #1e293b; color: #f8fafc; }
    td { padding: 5px 7px; border: 1px solid #cbd5e1; vertical-align: top; }
    tr:nth-child(even) td { background: #f8fafc; }
    code { font-family: Consolas, monospace; font-size: 8.3pt; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; }
    pre { background: #0f172a; color: #f8fafc; padding: 9px 11px; border-radius: 5px; overflow-x: hidden; white-space: pre-wrap; word-break: break-word; font-size: 8.2pt; }
    pre code { background: transparent; color: inherit; padding: 0; }
    blockquote { background: #eff6ff; border-left: 4px solid #3b82f6; margin: 10px 0; padding: 8px 12px; color: #1e3a8a; font-size: 9pt; }
    hr { border: none; border-top: 1px solid #e2e8f0; margin: 12px 0; }
  `;
}

function buildFullHtml(opts, sectionsHtml) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Proyecto Final IL370 — GastroManager MX</title>
  <style>${buildStyles()}</style>
</head>
<body>
  <div class="cover">
    <div>
      <span class="badge">Universidad del Noreste (UNE) · Clave IL370</span>
      <h1>GastroManager MX</h1>
      <div class="subtitle">Plataforma SaaS Multi-Tenant de Operación Restaurantera con Aseguramiento de Calidad de Software, Seguridad Verificada y Guía de Usuario</div>
      <div class="repo-box">
        <strong>URL del Repositorio Funcional (GitHub):</strong><br/>
        <a href="${escapeHtml(opts.repo)}">${escapeHtml(opts.repo)}</a><br/>
        <span style="font-size:8.6pt;color:#475569;">Incluye código fuente completo (monorepo NestJS + Next.js + Prisma + ESC/POS), suite automatizada de pruebas unitarias/E2E, pipeline CI y manuales operativos.</span>
      </div>
    </div>
    <table>
      <tbody>
        <tr><th style="width:34%;">Asignatura</th><td>Introducción al desarrollo de proyectos con calidad (IL370)</td></tr>
        <tr><th>Equipo / Autor</th><td><strong>${escapeHtml(opts.equipo)}</strong></td></tr>
        <tr><th>Estándares Aplicados</th><td>ISO/IEC 25010, IEEE Std 730-2014, ISO/IEC 33000 / 33020 (controles preparados frente a SOC 2 / ISO 27001)</td></tr>
        <tr><th>Estado de Verificación</th><td>0 errores TS/ESLint · 23/23 suites unitarias · 6/6 suites E2E con RLS · 18/18 módulos críticos &gt;= 80% cobertura</td></tr>
        <tr><th>Fecha de Entrega</th><td>${escapeHtml(opts.fecha)}</td></tr>
      </tbody>
    </table>
  </div>

  <div class="toc">
    <h2>Índice General del Entregable</h2>
    <ol>
      <li><strong>Ficha Técnica del Proyecto y Enlace al Repositorio Funcional</strong> (Arquitectura Monorepo y Alcance)</li>
      <li><strong>Evaluación de Calidad ISO/IEC 25010</strong> (4 Características Prioritarias, Justificación Restaurantera y KPIs)</li>
      <li><strong>Plan de Aseguramiento de Calidad (IEEE 730) y Capacidad de Procesos (ISO/IEC 33000)</strong></li>
      <li><strong>Reporte de Análisis Estático, Complejidad Ciclomática y Cobertura de Pruebas</strong></li>
      <li><strong>Rúbrica de Evaluación de Calidad (Matriz 4 Criterios × 3 Niveles Observables)</strong></li>
      <li><strong>Guía de Usuario Completa — GastroManager MX</strong> (Acceso, Roles, Caja Ciega, Comandero, KDS, Modo Offline, Inventario y CFDI 4.0)</li>
    </ol>
  </div>

  ${sectionsHtml}
</body>
</html>`;
}

function findEdgeBinary() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function main() {
  const opts = parseArgs(process.argv);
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

  const sectionsHtml = sources
    .map((s) => {
      const md = fs.readFileSync(path.join(ROOT_DIR, s.file), 'utf8');
      return `<section class="section"><div class="sec-tag">${escapeHtml(s.tag)}</div>${markdownToHtml(md, opts.repo)}</section>`;
    })
    .join('\n');

  const html = buildFullHtml(opts, sectionsHtml);
  const safeTeam = opts.equipo.replace(/[<>:"/\\|?*]/g, '_');
  const outPdf = path.join(ROOT_DIR, 'docs', 'academico', `ProyectoFinal_${safeTeam}_IL370.pdf`);
  const tmpHtml = path.join(os.tmpdir(), `il370-entregable-${Date.now()}.html`);
  fs.writeFileSync(tmpHtml, html, { encoding: 'utf8' });

  const browser = findEdgeBinary();
  if (!browser) {
    throw new Error('No se encontró Microsoft Edge o Google Chrome para exportar el PDF.');
  }

  execFileSync(
    browser,
    [
      '--headless',
      '--disable-gpu',
      '--no-pdf-header-footer',
      `--print-to-pdf=${outPdf}`,
      `file:///${tmpHtml.replace(/\\/g, '/')}`,
    ],
    { stdio: 'inherit' },
  );

  fs.unlinkSync(tmpHtml);
  console.log(`[IL370] PDF generado exitosamente: ${outPdf}`);
}

main();
