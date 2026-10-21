import { Module } from '@nestjs/common';
import { OperacionesController } from './operaciones.controller';
import { OperacionesService } from './operaciones.service';
import { AuthModule } from '../auth/auth.module';
import { InventarioModule } from '../inventario/inventario.module';

@Module({
  imports: [AuthModule, InventarioModule],
  controllers: [OperacionesController],
  providers: [OperacionesService],
})
export class OperacionesModule {}
