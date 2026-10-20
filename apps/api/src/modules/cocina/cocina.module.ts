import { Module } from '@nestjs/common';
import { CocinaController } from './cocina.controller';
import { CocinaService } from './cocina.service';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  controllers: [CocinaController],
  providers: [CocinaService],
})
export class CocinaModule {}
