const fs = require('fs');
const { execSync } = require('child_process');

console.log('Validando limpieza de BOM con Node.js...');
const files = execSync('git diff --cached --name-only -z').toString('utf8').split('\0').filter(Boolean);

let hasBom = false;
for (const file of files) {
  if (!fs.existsSync(file)) continue;
  const buffer = Buffer.alloc(3);
  const fd = fs.openSync(file, 'r');
  fs.readSync(fd, buffer, 0, 3, 0);
  fs.closeSync(fd);
  
  if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    console.error(ERROR: BOM detectado en . Guárdalo como UTF-8 sin BOM.);
    hasBom = true;
  }
}

if (hasBom) process.exit(1);
console.log('BOM-check OK.');