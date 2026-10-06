const fs = require('fs');
const path = 'apps/api/src/modules/operaciones/operaciones.service.ts';
let svc = fs.readFileSync(path, 'utf8');

const badBlock = /import \{ PrismaService \}\r?\nimport \* as bcrypt from 'bcrypt';\r?\nimport \{ AuditService \} from '\.\.\/audit\/audit\.service';\r?\nimport \{ ForbiddenException \} from '@nestjs\/common'; from '\.\.\/\.\.\/prisma\/prisma\.service';/g;

const goodBlock = `import { PrismaService } from '../../prisma/prisma.service';
import * as bcrypt from 'bcrypt';
import { AuditService } from '../audit/audit.service';
import { ForbiddenException } from '@nestjs/common';`;

svc = svc.replace(badBlock, goodBlock);

fs.writeFileSync(path, svc, 'utf8');
console.log("Imports sanitizados en OperacionesService.");