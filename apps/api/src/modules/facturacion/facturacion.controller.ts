import { Body, Controller, Get, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';
import {
  ActualizarProductosFiscalesMasivoDto,
  CargarCsdDto,
  UpsertClienteFacturacionDto,
  UpsertEmisorFiscalDto,
} from './dto/emisor.dto';
import { EmisorFiscalService } from './emisor-fiscal.service';

@Controller('facturacion')
export class FacturacionController {
  constructor(private readonly emisorService: EmisorFiscalService) {}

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
}
