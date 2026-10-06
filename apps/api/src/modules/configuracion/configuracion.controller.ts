import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards, Req, ParseIntPipe } from '@nestjs/common';
import { ConfiguracionService } from './configuracion.service';
import { CreateZonaDto, CreateMesaDto, CreatePersonalDto, AbrirTurnoDto, CerrarTurnoDto, CajaMovimientoDto } from './dto';
import { AuthGuard } from '../auth/auth.guard';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';

@UseGuards(AuthGuard)
@Controller('configuracion')
export class ConfiguracionController {
  constructor(private readonly configuracionService: ConfiguracionService) {}

  // ... (Zonas, Mesas, Personal se mantienen publicos para admin/gerente) ...
  @RequirePermissions('personal:admin')
  @Post('zonas') createZona(@Body() dto: CreateZonaDto) { return this.configuracionService.createZona(dto); }
  @Get('zonas') findAllZonas() { return this.configuracionService.findAllZonas(); }

  @RequirePermissions('mesas:limpiar')
  @Patch('mesas/:id/liberar') liberarMesa(@Param('id', ParseIntPipe) id: number) { return this.configuracionService.updateMesa(id, { estado: 'disponible' } as any); }

  @RequirePermissions('personal:admin')
  @Post('mesas') createMesa(@Body() dto: CreateMesaDto) { return this.configuracionService.createMesa(dto); }
  @Get('mesas') findAllMesas() { return this.configuracionService.findAllMesas(); }

  @RequirePermissions('personal:admin')
  @Patch('mesas/:id') updateMesa(@Param('id', ParseIntPipe) id: number, @Body() dto: Partial<CreateMesaDto>) { return this.configuracionService.updateMesa(id, dto); }

  @RequirePermissions('personal:admin')
  @Post('personal') createPersonal(@Body() dto: CreatePersonalDto) { return this.configuracionService.createPersonal(dto); }
  @Get('personal') findAllPersonal() { return this.configuracionService.findAllPersonal(); }

  @RequirePermissions('personal:admin')
  @Patch('personal/:id') updatePersonal(@Param('id', ParseIntPipe) id: number, @Body() dto: Partial<CreatePersonalDto>) { return this.configuracionService.updatePersonal(id, dto); }

  @RequirePermissions('personal:admin')
  @Delete('personal/:id') deactivatePersonal(@Param('id', ParseIntPipe) id: number) { return this.configuracionService.deactivatePersonal(id); }

  @Get('roles') findAllRoles() { return this.configuracionService.findAllRoles(); }

  // --- TURNOS Y CAJA ---

  @RequirePermissions('turnos:abrir')
  @Post('turnos/abrir')
  abrirTurno(@Body() dto: AbrirTurnoDto, @Req() req: any) {
    return this.configuracionService.abrirTurno(dto, req.user.sub);
  }

  @RequirePermissions('caja:movimientos')
  @Post('turnos/:id/movimientos')
  movimientoCaja(@Param('id', ParseIntPipe) id: number, @Body() dto: CajaMovimientoDto, @Req() req: any) {
    return this.configuracionService.registrarMovimientoCaja(id, dto, req.user);
  }

  @RequirePermissions('turnos:cerrar')
  @Post('turnos/:id/cerrar')
  cerrarTurno(@Param('id', ParseIntPipe) id: number, @Body() dto: CerrarTurnoDto, @Req() req: any) {
    return this.configuracionService.cerrarTurno(id, dto, req.user);
  }

  @Get('turnos/activo')
  getTurnoActivo(@Req() req: any) {
    return this.configuracionService.getTurnoActivo(req.user.sub);
  }

  @RequirePermissions('reportes:ver')
  @Get('turnos/:id/corte')
  getCorteZ(@Param('id', ParseIntPipe) id: number) {
    return this.configuracionService.getCorteZ(id);
  }
}
