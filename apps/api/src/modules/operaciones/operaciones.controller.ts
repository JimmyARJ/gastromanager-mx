import { CancelarOrdenDto, AplicarDescuentoDto } from './dto';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Controller, Get, Post, Patch, Param, Body, UseGuards, Req, ParseIntPipe } from '@nestjs/common';
import { OperacionesService } from './operaciones.service';
import { CreateOrdenDto, CreatePagoDto, UpdateMesaDto } from './dto';
import { AuthGuard } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('operaciones')
export class OperacionesController {
  constructor(private readonly operacionesService: OperacionesService) {}

  // â”€â”€â”€ MESAS â”€â”€â”€
  @Get('mesas')
  findAllMesas() {
    return this.operacionesService.findAllMesas();
  }

  @Patch('mesas/:id')
  updateMesa(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateMesaDto) {
    return this.operacionesService.updateMesaEstado(id, dto.estado);
  }

  // â”€â”€â”€ Ã“RDENES â”€â”€â”€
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

  // â”€â”€â”€ PAGOS â”€â”€â”€
  @Post('pagos')
  registrarPago(@Body() dto: CreatePagoDto) {
    return this.operacionesService.registrarPago(dto);
  }

  @RequirePermissions('ordenes:enviar')
  @Post('ordenes/:id/enviar-cocina')
  enviarCocina(@Param('id') id: string) {
    return this.operacionesService.enviarCocina(id as any);
  }

  @Post('ordenes/:id/cancelar')
  cancelarOrden(@Param('id') id: string, @Body() dto: CancelarOrdenDto, @Req() req: any) {
    return this.operacionesService.cancelarOrden(id as any, dto, req.user.sub);
  }

  @Post('ordenes/:id/descuento')
  aplicarDescuento(@Param('id') id: string, @Body() dto: AplicarDescuentoDto, @Req() req: any) {
    return this.operacionesService.aplicarDescuento(id as any, dto, req.user.sub);
  }
}
