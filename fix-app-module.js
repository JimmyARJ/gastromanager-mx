const fs = require('fs');

const path = 'apps/api/src/app.module.ts';
let code = fs.readFileSync(path, 'utf8');

// Eliminar importaciones duplicadas
const lines = code.split('\n');
const seen = new Set();
const newLines = [];

for (let line of lines) {
  const trimmed = line.trim();
  if (trimmed.startsWith('import ')) {
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
  }
  if (trimmed.startsWith('from ')) continue; // remover tokens huerfanos
  newLines.push(line);
}

code = newLines.join('\n');
fs.writeFileSync(path, code, 'utf8');
console.log('app.module.ts desduplicado y sanitizado.');

// Verificar que OperacionesModule y Service esten correctos
const opsSvc = fs.readFileSync('apps/api/src/modules/operaciones/operaciones.service.ts', 'utf8');
if (opsSvc.includes('enviarCocina')) {
  console.log('enviarCocina existe.');
} else {
  console.log('enviarCocina FALTANTE.');
}