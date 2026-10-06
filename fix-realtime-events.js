const fs = require('fs');
const path = require('path');

// --- Inyectar en CocinaService ---
const cocinaSvcPath = 'apps/api/src/modules/cocina/cocina.service.ts';
let cocinaSvc = fs.readFileSync(cocinaSvcPath, 'utf8');

if (!cocinaSvc.includes('RealtimeService')) {
  cocinaSvc = cocinaSvc.replace(
    "import { AuditService } from '../audit/audit.service';", 
    "import { AuditService } from '../audit/audit.service';\nimport { RealtimeService } from '../realtime/realtime.service';"
  );
  cocinaSvc = cocinaSvc.replace(
    "constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}",
    "constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly realtime: RealtimeService) {}"
  );
  
  // Update Estado
  cocinaSvc = cocinaSvc.replace(
    "return res;\n    });\n  }\n\n  async bumpRonda",
    "this.realtime.emit(tenantId, 'PLATILLO_ESTADO_ACTUALIZADO', { ordenId: detalle.ordenId.toString(), detalleId: id.toString(), nuevoEstado });\n      return res;\n    });\n  }\n\n  async bumpRonda"
  );
  
  // Bump Ronda
  cocinaSvc = cocinaSvc.replace(
    "return { bumped: detalles.length };\n    });",
    "this.realtime.emit(tenantId, 'RONDA_LISTA', { ordenId, ronda });\n      return { bumped: detalles.length };\n    });"
  );
  
  fs.writeFileSync(cocinaSvcPath, cocinaSvc, 'utf8');
}

// --- Inyectar en OperacionesService ---
const opsSvcPath = 'apps/api/src/modules/operaciones/operaciones.service.ts';
let opsSvc = fs.readFileSync(opsSvcPath, 'utf8');

if (opsSvc.includes('enviarCocina') && !opsSvc.includes('RealtimeService')) {
  opsSvc = opsSvc.replace(
    "import { AuditService } from '../audit/audit.service';", 
    "import { AuditService } from '../audit/audit.service';\nimport { RealtimeService } from '../realtime/realtime.service';"
  );
  opsSvc = opsSvc.replace(
    "constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}",
    "constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly realtime: RealtimeService) {}"
  );
  
  opsSvc = opsSvc.replace(
    "return { message: 'Orden enviada a cocina', itemsEnviados: result.count, ronda: nuevaRonda };",
    "this.realtime.emit(tenantId, 'NUEVA_COMANDA', { ordenId: id.toString(), ronda: nuevaRonda });\n      return { message: 'Orden enviada a cocina', itemsEnviados: result.count, ronda: nuevaRonda };"
  );
  
  fs.writeFileSync(opsSvcPath, opsSvc, 'utf8');
}