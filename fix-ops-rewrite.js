const fs = require('fs');
const path = 'apps/api/src/modules/operaciones/operaciones.service.ts';
let svc = fs.readFileSync(path, 'utf8');

// Eliminar todo desde el inicio del archivo hasta antes del @Injectable() y poner los imports correctos
const importsLimpios = `import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeService } from '../realtime/realtime.service';
import * as bcrypt from 'bcrypt';
import { CreateOrdenDto, CreatePagoDto } from './dto';
import { calcularOrden } from './domain/pricing';
import { Prisma } from '@prisma/client';
const Decimal = Prisma.Decimal;

`;

svc = svc.replace(/^[\s\S]*?(?=@Injectable\(\))/m, importsLimpios);

fs.writeFileSync(path, svc, 'utf8');
console.log("Cabecera de OperacionesService reconstruida limpiamente.");