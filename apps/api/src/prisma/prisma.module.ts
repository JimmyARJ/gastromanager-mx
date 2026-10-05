// ─────────────────────────────────────────────────
// prisma.module.ts — Módulo de Prisma
// ─────────────────────────────────────────────────
// ¿POR QUÉ UN MÓDULO SEPARADO PARA PRISMA?
// Porque PrismaService necesita ser compartido por TODOS los módulos
// (ordenes, productos, pagos, etc). Si lo pones en AppModule directamente,
// cada módulo tendría que importar AppModule completo (dependencia circular).
//
// Con un módulo propio + `Global()`, lo registras UNA VEZ y está disponible
// en toda la app sin re-importar. Limpio y desacoplado.

import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Global() // Disponible en toda la app sin importarlo en cada módulo
@Module({
  providers: [PrismaService],
  exports: [PrismaService], // exports: permite que otros módulos lo usen
})
export class PrismaModule {}
