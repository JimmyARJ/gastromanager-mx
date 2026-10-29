import { Module } from '@nestjs/common';
import { ImpresionService } from './impresion.service';
import { ImpresionController } from './impresion.controller';
import { AuditModule } from '../audit/audit.module';
import { RealtimeModule } from '../realtime/realtime.module';

@Module({
  imports: [AuditModule, RealtimeModule],
  controllers: [ImpresionController],
  providers: [ImpresionService],
  exports: [ImpresionService],
})
export class ImpresionModule {}
