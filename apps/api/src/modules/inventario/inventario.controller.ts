import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Param,
  Body,
  Query,
  Req,
  Res,
  ParseIntPipe,
} from '@nestjs/common';
import { Response } from 'express';
import { InventarioService } from './inventario.service';
import {
  CreateInsumoDto,
  UpdateInsumoDto,
  ImportInsumosCsvDto,
  CreateProveedorDto,
  UpdateProveedorDto,
  CreateCompraDto,
  RegistrarMermaDto,
  RegistrarAjusteDto,
  RegistrarConteoFisicoDto,
  UpsertRecetaDto,
} from './dto/inventario.dto';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { RequireFeature } from '../../common/decorators/require-feature.decorator';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';

@RequireFeature('inventario')
@Controller('inventario')
export class InventarioController {
  constructor(private readonly inventarioService: InventarioService) {}

  @RequirePermissions('inventario:ver')
  @Get('insumos')
  findAllInsumos(@Query('soloStockBajo') soloStockBajo?: string) {
    return this.inventarioService.findAllInsumos(soloStockBajo === 'true');
  }

  @RequirePermissions('inventario:editar')
  @Post('insumos')
  createInsumo(@Body() dto: CreateInsumoDto, @Req() req: AuthenticatedRequest) {
    return this.inventarioService.createInsumo(dto, req.user.sub);
  }

  @RequirePermissions('inventario:editar')
  @Patch('insumos/:id')
  updateInsumo(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateInsumoDto) {
    return this.inventarioService.updateInsumo(id, dto);
  }

  @RequirePermissions('inventario:editar')
  @Post('insumos/import-csv')
  importCsv(@Body() dto: ImportInsumosCsvDto, @Req() req: AuthenticatedRequest) {
    return this.inventarioService.importarCsv(dto, req.user.sub);
  }

  @RequirePermissions('inventario:ver')
  @Get('proveedores')
  findAllProveedores() {
    return this.inventarioService.findAllProveedores();
  }

  @RequirePermissions('inventario:editar')
  @Post('proveedores')
  createProveedor(@Body() dto: CreateProveedorDto) {
    return this.inventarioService.createProveedor(dto);
  }

  @RequirePermissions('inventario:editar')
  @Patch('proveedores/:id')
  updateProveedor(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProveedorDto) {
    return this.inventarioService.updateProveedor(id, dto);
  }

  @RequirePermissions('inventario:ver')
  @Get('movimientos')
  findMovimientos(@Query('insumoId') insumoId?: string, @Query('limit') limit?: string) {
    const id = insumoId ? parseInt(insumoId, 10) : undefined;
    const max = limit ? parseInt(limit, 10) : 100;
    return this.inventarioService.findMovimientos(id, max);
  }

  @RequirePermissions('inventario:ver')
  @Get('compras')
  findAllCompras() {
    return this.inventarioService.findAllCompras();
  }

  @RequirePermissions('compras:registrar')
  @Post('compras')
  registrarCompra(@Body() dto: CreateCompraDto, @Req() req: AuthenticatedRequest) {
    return this.inventarioService.registrarCompra(dto, req.user.sub);
  }

  @RequirePermissions('inventario:merma')
  @Post('mermas')
  registrarMerma(@Body() dto: RegistrarMermaDto, @Req() req: AuthenticatedRequest) {
    return this.inventarioService.registrarMerma(dto, req.user.sub);
  }

  @RequirePermissions('inventario:ajustar')
  @Post('ajustes')
  registrarAjuste(@Body() dto: RegistrarAjusteDto, @Req() req: AuthenticatedRequest) {
    return this.inventarioService.registrarAjuste(dto, req.user.sub);
  }

  @RequirePermissions('inventario:ajustar')
  @Post('conteo-fisico')
  registrarConteoFisico(
    @Body() dto: RegistrarConteoFisicoDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventarioService.registrarConteoFisico(dto, req.user.sub);
  }

  @RequirePermissions('inventario:ver')
  @Get('recetas/:productoId')
  getReceta(@Param('productoId', ParseIntPipe) productoId: number) {
    return this.inventarioService.getRecetaProducto(productoId);
  }

  @RequirePermissions('inventario:ver')
  @Get('recetas/producto/:productoId')
  getRecetaByProducto(@Param('productoId', ParseIntPipe) productoId: number) {
    return this.inventarioService.getRecetaProducto(productoId);
  }

  @RequirePermissions('recetas:editar')
  @Put('recetas/:productoId')
  upsertReceta(
    @Param('productoId', ParseIntPipe) productoId: number,
    @Body() dto: UpsertRecetaDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventarioService.upsertRecetaProducto(productoId, dto, req.user.sub);
  }

  @RequirePermissions('recetas:editar')
  @Put('recetas/producto/:productoId')
  upsertRecetaByProducto(
    @Param('productoId', ParseIntPipe) productoId: number,
    @Body() dto: UpsertRecetaDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventarioService.upsertRecetaProducto(productoId, dto, req.user.sub);
  }

  @RequireFeature('reportes_avanzados')
  @RequirePermissions('reportes:ver')
  @Get('reportes')
  getReporte(@Query('desde') desde?: string, @Query('hasta') hasta?: string) {
    return this.inventarioService.getReporteInventario(desde, hasta);
  }

  @RequireFeature('reportes_avanzados')
  @RequirePermissions('reportes:exportar')
  @Get('reportes/csv')
  async exportarReporteCsv(
    @Res() res: Response,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    const csv = await this.inventarioService.exportarReporteCsv(desde, hasta);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="reporte-inventario-costos.csv"`,
    );
    res.status(200).send(csv);
  }
}
