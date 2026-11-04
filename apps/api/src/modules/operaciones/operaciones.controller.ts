import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  UseGuards,
  Req,
  Headers,
  ParseIntPipe,
} from '@nestjs/common';
import { OperacionesService } from './operaciones.service';
import {
  CreateOrdenDto,
  AddDetallesOrdenDto,
  CreatePagoDto,
  UpdateMesaDto,
  CancelarOrdenDto,
  AplicarDescuentoDto,
  SyncOfflineMutationDto,
  ResolverOrdenRevisionDto,
} from './dto';
import { AuthGuard } from '../auth/auth.guard';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { AllowWhenSuspended } from '../../common/decorators/allow-when-suspended.decorator';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';

@UseGuards(AuthGuard)
@Controller('operaciones')
export class OperacionesController {
  constructor(private readonly operacionesService: OperacionesService) {}

  @RequirePermissions('mesas:ver')
  @Get('mesas')
  findAllMesas() {
    return this.operacionesService.findAllMesas();
  }

  @AllowWhenSuspended()
  @RequirePermissions('mesas:limpiar')
  @Patch('mesas/:id')
  updateMesa(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateMesaDto) {
    return this.operacionesService.updateMesaEstado(id, dto.estado);
  }

  @RequirePermissions('ordenes:crear')
  @Post('ordenes')
  createOrden(@Body() dto: CreateOrdenDto, @Req() req: AuthenticatedRequest) {
    return this.operacionesService.createOrden(dto, req.user.sub);
  }

  @RequirePermissions('ordenes:ver')
  @Get('ordenes/:id')
  findOrden(@Param('id') id: string) {
    return this.operacionesService.findOrden(BigInt(id));
  }

  @RequirePermissions('ordenes:ver')
  @Get('ordenes-activas')
  findAllOrdenesAbiertas() {
    return this.operacionesService.findAllOrdenesAbiertas();
  }

  @RequirePermissions('ordenes:ver')
  @Get('ordenes/mesa/:mesaId')
  findOrdenesByMesa(@Param('mesaId', ParseIntPipe) mesaId: number) {
    return this.operacionesService.findOrdenesByMesa(mesaId);
  }

  @RequirePermissions('ordenes:crear')
  @Post('ordenes/:id/items')
  addItems(@Param('id') id: string, @Body() body: AddDetallesOrdenDto) {
    return this.operacionesService.addDetalleToOrden(BigInt(id), body.detalles);
  }

  @AllowWhenSuspended()
  @RequirePermissions('pagos:autorizar')
  @Post('ordenes/:id/cerrar')
  cerrarOrden(@Param('id') id: string) {
    return this.operacionesService.cerrarOrden(BigInt(id));
  }

  @AllowWhenSuspended()
  @RequirePermissions('pagos:autorizar')
  @Post('pagos')
  registrarPago(
    @Body() dto: CreatePagoDto,
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') headerIdempotencyKey?: string,
  ) {
    return this.operacionesService.registrarPago(dto, req.user.sub, headerIdempotencyKey);
  }

  @RequirePermissions('ordenes:enviar')
  @Post('ordenes/:id/enviar-cocina')
  enviarCocina(@Param('id') id: string) {
    return this.operacionesService.enviarCocina(id);
  }

  @RequirePermissions('ordenes:ver')
  @Post('ordenes/:id/cancelar')
  cancelarOrden(
    @Param('id') id: string,
    @Body() dto: CancelarOrdenDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.operacionesService.cancelarOrden(id, dto, req.user.sub);
  }

  @RequirePermissions('ordenes:ver')
  @Post('ordenes/:id/descuento')
  aplicarDescuento(
    @Param('id') id: string,
    @Body() dto: AplicarDescuentoDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.operacionesService.aplicarDescuento(id, dto, req.user.sub);
  }

  @AllowWhenSuspended()
  @RequirePermissions('ordenes:crear')
  @Post('offline/sync')
  sincronizarOffline(
    @Body() dto: SyncOfflineMutationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.operacionesService.sincronizarMutacionOffline(dto, req.user.sub);
  }

  @RequirePermissions('ordenes:ver')
  @Get('offline/pendientes-revision')
  listarPendientesRevision() {
    return this.operacionesService.listarOrdenesRequiereRevision();
  }

  @AllowWhenSuspended()
  @RequirePermissions('ordenes:cancelar')
  @Post('offline/ordenes/:id/resolver')
  resolverOrdenRevision(
    @Param('id') id: string,
    @Body() dto: ResolverOrdenRevisionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.operacionesService.resolverOrdenRevision(id, dto, req.user.sub);
  }
}
