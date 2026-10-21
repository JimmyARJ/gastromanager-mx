import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  Req,
  ParseIntPipe,
} from '@nestjs/common';
import { ConfiguracionService } from './configuracion.service';
import {
  CreateZonaDto,
  CreateMesaDto,
  CreatePersonalDto,
  UpdatePersonalDto,
  AbrirTurnoDto,
  CerrarTurnoDto,
  CajaMovimientoDto,
} from './dto';
import { AuthGuard } from '../auth/auth.guard';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { AllowWhenSuspended } from '../../common/decorators/allow-when-suspended.decorator';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';

@UseGuards(AuthGuard)
@Controller('configuracion')
export class ConfiguracionController {
  constructor(private readonly configuracionService: ConfiguracionService) {}

  @RequirePermissions('personal:admin')
  @Post('zonas')
  createZona(@Body() dto: CreateZonaDto) {
    return this.configuracionService.createZona(dto);
  }

  @RequirePermissions('mesas:ver')
  @Get('zonas')
  findAllZonas() {
    return this.configuracionService.findAllZonas();
  }

  @RequirePermissions('personal:admin')
  @Delete('zonas/:id')
  deactivateZona(@Param('id', ParseIntPipe) id: number, @Req() req: AuthenticatedRequest) {
    return this.configuracionService.deactivateZona(id, req.user.sub);
  }

  @AllowWhenSuspended()
  @RequirePermissions('mesas:limpiar')
  @Patch('mesas/:id/liberar')
  liberarMesa(@Param('id', ParseIntPipe) id: number) {
    return this.configuracionService.liberarMesa(id);
  }

  @RequirePermissions('personal:admin')
  @Post('mesas')
  createMesa(@Body() dto: CreateMesaDto) {
    return this.configuracionService.createMesa(dto);
  }

  @RequirePermissions('mesas:ver')
  @Get('mesas')
  findAllMesas() {
    return this.configuracionService.findAllMesas();
  }

  @RequirePermissions('personal:admin')
  @Patch('mesas/:id')
  updateMesa(@Param('id', ParseIntPipe) id: number, @Body() dto: Partial<CreateMesaDto>) {
    return this.configuracionService.updateMesa(id, dto);
  }

  @RequirePermissions('personal:admin')
  @Delete('mesas/:id')
  deactivateMesa(@Param('id', ParseIntPipe) id: number, @Req() req: AuthenticatedRequest) {
    return this.configuracionService.deactivateMesa(id, req.user.sub);
  }

  @RequirePermissions('personal:admin')
  @Post('personal')
  createPersonal(@Body() dto: CreatePersonalDto) {
    return this.configuracionService.createPersonal(dto);
  }

  @RequirePermissions('personal:admin')
  @Get('personal')
  findAllPersonal() {
    return this.configuracionService.findAllPersonal();
  }

  @RequirePermissions('personal:admin')
  @Patch('personal/:id')
  updatePersonal(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdatePersonalDto) {
    return this.configuracionService.updatePersonal(id, dto);
  }

  @RequirePermissions('personal:admin')
  @Delete('personal/:id')
  deactivatePersonal(@Param('id', ParseIntPipe) id: number, @Req() req: AuthenticatedRequest) {
    return this.configuracionService.deactivatePersonal(id, req.user.sub);
  }

  @RequirePermissions('personal:admin')
  @Get('roles')
  findAllRoles() {
    return this.configuracionService.findAllRoles();
  }

  // --- TURNOS Y CAJA ---

  @RequirePermissions('turnos:abrir')
  @Post('turnos/abrir')
  abrirTurno(@Body() dto: AbrirTurnoDto, @Req() req: AuthenticatedRequest) {
    return this.configuracionService.abrirTurno(dto, req.user.sub);
  }

  @RequirePermissions('caja:movimientos')
  @Post('turnos/:id/movimientos')
  movimientoCaja(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CajaMovimientoDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.configuracionService.registrarMovimientoCaja(id, dto, req.user);
  }

  @AllowWhenSuspended()
  @RequirePermissions('turnos:cerrar')
  @Post('turnos/:id/cerrar')
  cerrarTurno(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CerrarTurnoDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.configuracionService.cerrarTurno(id, dto, req.user);
  }

  @RequirePermissions('ordenes:ver')
  @Get('turnos/activo')
  getTurnoActivo(@Req() req: AuthenticatedRequest) {
    return this.configuracionService.getTurnoActivo(req.user.sub);
  }

  @RequirePermissions('reportes:ver')
  @Get('turnos/:id/corte')
  getCorteZ(@Param('id', ParseIntPipe) id: number) {
    return this.configuracionService.getCorteZ(id);
  }
}
