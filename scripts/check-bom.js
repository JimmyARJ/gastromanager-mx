const fs = require('fs');
const { execSync } = require('child_process');

const staged = execSync('git diff --cached --name-only -z').toString('utf8').split('\0').filter(Boolean);
const tracked = execSync('git ls-files -z').toString('utf8').split('\0').filter(Boolean);
const files = Array.from(new Set([...staged, ...tracked]));
let hasBom = false;

for (const file of files) {
  if (!fs.existsSync(file)) continue;
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size < 2) continue;
  const buffer = Buffer.alloc(Math.min(3, stat.size));
  const fd = fs.openSync(file, 'r');
  fs.readSync(fd, buffer, 0, buffer.length, 0);
  fs.closeSync(fd);

  const utf8Bom = buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf;
  const utf16Bom = (buffer[0] === 0xff && buffer[1] === 0xfe) || (buffer[0] === 0xfe && buffer[1] === 0xff);

  if (utf8Bom || utf16Bom) {
    console.error('ERROR: BOM detectado en ' + file);
    hasBom = true;
  }
}

if (hasBom) process.exit(1);