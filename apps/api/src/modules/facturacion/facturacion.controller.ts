import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';
import { AutofacturaService } from './autofactura.service';
import { CfdiCancelacionService } from './cfdi-cancelacion.service';
import { CfdiService } from './cfdi.service';
import { CancelarCfdiDto, EmitirCfdiOrdenDto, EmitirFacturaGlobalDto } from './dto/cfdi.dto';
import { FacturaGlobalService } from './factura-global.service';
import {
  ActualizarProductosFiscalesMasivoDto,
  CargarCsdDto,
  UpsertClienteFacturacionDto,
  UpsertEmisorFiscalDto,
} from './dto/emisor.dto';
import { EmisorFiscalService } from './emisor-fiscal.service';

@Controller('facturacion')
export class FacturacionController {
  constructor(
    private readonly emisorService: EmisorFiscalService,
    private readonly cfdiService: CfdiService,
    private readonly autofacturaService: AutofacturaService,
    private readonly facturaGlobalService: FacturaGlobalService,
    private readonly cancelacionService: CfdiCancelacionService,
  ) {}

  @Public()
  @Get('catalogos')
  listarCatalogos(@Query('catalogo') catalogo?: string) {
    return this.emisorService.listarCatalogos(catalogo);
  }

  @RequirePermissions('facturacion:ver')
  @Get('emisor')
  obtenerEmisor() {
    return this.emisorService.obtenerEmisor();
  }

  @RequirePermissions('facturacion:configurar')
  @Put('emisor')
  guardarEmisor(@Req() req: AuthenticatedRequest, @Body() dto: UpsertEmisorFiscalDto) {
    return this.emisorService.guardarEmisor(req.user.sub, dto);
  }

  @RequirePermissions('facturacion:configurar')
  @Post('emisor/csd')
  cargarCsd(@Req() req: AuthenticatedRequest, @Body() dto: CargarCsdDto) {
    return this.emisorService.cargarCsd(req.user.sub, dto);
  }

  @RequirePermissions('facturacion:configurar')
  @Patch('productos/datos-fiscales/masivo')
  actualizarProductosMasivo(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ActualizarProductosFiscalesMasivoDto,
  ) {
    return this.emisorService.actualizarProductosFiscalesMasivo(req.user.sub, dto);
  }

  @RequirePermissions('facturacion:ver')
  @Get('clientes')
  listarClientes(@Query('search') search?: string) {
    return this.emisorService.listarClientesFrecuentes(search);
  }

  @RequirePermissions('facturacion:emitir')
  @Post('clientes')
  guardarCliente(@Body() dto: UpsertClienteFacturacionDto) {
    return this.emisorService.guardarClienteFrecuente(dto);
  }

  @RequirePermissions('facturacion:ver')
  @Get('ordenes/:ordenId/qr-token')
  generarQrOrden(@Req() req: AuthenticatedRequest, @Param('ordenId') ordenId: string) {
    if (!/^\d+$/.test(ordenId)) {
      throw new BadRequestException({
        code: 'ORDEN_ID_INVALIDO',
        mensaje: 'ID de orden inválido.',
      });
    }
    return this.autofacturaService.generarQrParaOrden(req.user.tenantId, BigInt(ordenId));
  }

  @RequirePermissions('facturacion:emitir')
  @Post('ordenes/:ordenId/emitir')
  emitirParaOrden(
    @Req() req: AuthenticatedRequest,
    @Param('ordenId') ordenId: string,
    @Body() dto: EmitirCfdiOrdenDto,
  ) {
    if (!/^\d+$/.test(ordenId)) {
      throw new BadRequestException({
        code: 'ORDEN_ID_INVALIDO',
        mensaje: 'ID de orden inválido.',
      });
    }
    return this.cfdiService.emitirParaOrden(req.user.tenantId, BigInt(ordenId), dto, req.user.sub);
  }

  @RequirePermissions('facturacion:ver')
  @Get('global/conciliacion')
  conciliarGlobal(
    @Req() req: AuthenticatedRequest,
    @Query('fechaInicio') fechaInicio: string,
    @Query('fechaFin') fechaFin: string,
  ) {
    return this.facturaGlobalService.conciliarPeriodo(req.user.tenantId, fechaInicio, fechaFin);
  }

  @RequirePermissions('facturacion:emitir')
  @Post('global/emitir')
  emitirGlobal(@Req() req: AuthenticatedRequest, @Body() dto: EmitirFacturaGlobalDto) {
    return this.facturaGlobalService.emitirFacturaGlobal(req.user.tenantId, dto, req.user.sub);
  }

  @RequirePermissions('facturacion:ver')
  @Get('cfdis')
  listarCfdis(
    @Query('estado') estado?: string,
    @Query('rfc') rfc?: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    return this.cfdiService.listarCfdis({ estado, rfc, desde, hasta });
  }

  @RequirePermissions('facturacion:ver')
  @Get('cfdis/:id')
  obtenerCfdi(@Param('id') id: string) {
    return this.cfdiService.obtenerDetalle(id);
  }

  @RequirePermissions('facturacion:emitir')
  @Post('cfdis/:id/reintentar')
  reintentarCfdi(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.cfdiService.ejecutarTimbradoDeCfdi(req.user.tenantId, id, req.user.sub);
  }

  @RequirePermissions('facturacion:cancelar')
  @Post('cfdis/:id/cancelar')
  cancelarCfdi(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: CancelarCfdiDto,
  ) {
    return this.cancelacionService.cancelarCfdi(req.user.tenantId, id, dto, req.user.sub);
  }

  @RequirePermissions('facturacion:ver')
  @Get('cfdis/:id/estatus-sat')
  estatusSat(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.cancelacionService.consultarEstatusSat(req.user.tenantId, id);
  }

  @RequirePermissions('facturacion:ver')
  @Get('cfdis/:id/xml')
  async descargarXml(@Param('id') id: string, @Res() res: Response) {
    const cfdi = await this.cfdiService.obtenerDetalle(id);
    if (!cfdi.xmlContent) {
      throw new BadRequestException({
        code: 'XML_NO_DISPONIBLE',
        mensaje: 'El comprobante aún no cuenta con XML timbrado.',
      });
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="CFDI-${cfdi.serie}-${cfdi.folioFiscal}-${cfdi.uuidFiscal ?? cfdi.id}.xml"`,
    );
    res.send(cfdi.xmlContent);
  }

  @RequirePermissions('facturacion:ver')
  @Get('cfdis/:id/pdf')
  async descargarPdf(@Param('id') id: string, @Res() res: Response) {
    const cfdi = await this.cfdiService.obtenerDetalle(id);
    if (!cfdi.pdfBase64) {
      throw new BadRequestException({
        code: 'PDF_NO_DISPONIBLE',
        mensaje: 'El comprobante aún no cuenta con PDF timbrado.',
      });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="CFDI-${cfdi.serie}-${cfdi.folioFiscal}-${cfdi.uuidFiscal ?? cfdi.id}.pdf"`,
    );
    res.send(Buffer.from(cfdi.pdfBase64, 'base64'));
  }
}
