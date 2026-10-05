import { Controller, Get, Post, Patch, Param, Body, UseGuards, Req, ParseIntPipe } from '@nestjs/common';
import { OperacionesService } from './operaciones.service';
import { CreateOrdenDto, CreatePagoDto, UpdateMesaDto } from './dto';
import { AuthGuard } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('operaciones')
export class OperacionesController {
  constructor(private readonly operacionesService: OperacionesService) {}

  // ─── MESAS ───
  @Get('mesas')
  findAllMesas() {
    return this.operacionesService.findAllMesas();
  }

  @Patch('mesas/:id')
  updateMesa(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateMesaDto) {
    return this.operacionesService.updateMesaEstado(id, dto.estado);
  }

  // ─── ÓRDENES ───
  @Post('ordenes')
  createOrden(@Body() dto: CreateOrdenDto, @Req() req: any) {
    return this.operacionesService.createOrden(dto, req.user.sub);
  }

  @Get('ordenes/:id')
  findOrden(@Param('id') id: string) {
    return this.operacionesService.findOrden(BigInt(id));
  }

  @Get('ordenes/mesa/:mesaId')
  findOrdenesByMesa(@Param('mesaId', ParseIntPipe) mesaId: number) {
    return this.operacionesService.findOrdenesByMesa(mesaId);
  }

  @Post('ordenes/:id/items')
  addItems(@Param('id') id: string, @Body() body: { detalles: CreateOrdenDto['detalles'] }) {
    return this.operacionesService.addDetalleToOrden(BigInt(id), body.detalles);
  }

  @Post('ordenes/:id/cerrar')
  cerrarOrden(@Param('id') id: string) {
    return this.operacionesService.cerrarOrden(BigInt(id));
  }

  // ─── PAGOS ───
  @Post('pagos')
  registrarPago(@Body() dto: CreatePagoDto) {
    return this.operacionesService.registrarPago(dto);
  }
}
