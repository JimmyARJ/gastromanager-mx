import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards, Req, ParseIntPipe } from '@nestjs/common';
import { ConfiguracionService } from './configuracion.service';
import { CreateZonaDto, CreateMesaDto, CreatePersonalDto, AbrirTurnoDto } from './dto';
import { AuthGuard } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('configuracion')
export class ConfiguracionController {
  constructor(private readonly configuracionService: ConfiguracionService) {}

  // ─── ZONAS ───
  @Post('zonas')
  createZona(@Body() dto: CreateZonaDto) {
    return this.configuracionService.createZona(dto);
  }

  @Get('zonas')
  findAllZonas() {
    return this.configuracionService.findAllZonas();
  }

  // ─── MESAS ───
  @Post('mesas')
  createMesa(@Body() dto: CreateMesaDto) {
    return this.configuracionService.createMesa(dto);
  }

  @Get('mesas')
  findAllMesas() {
    return this.configuracionService.findAllMesas();
  }

  @Patch('mesas/:id')
  updateMesa(@Param('id', ParseIntPipe) id: number, @Body() dto: Partial<CreateMesaDto>) {
    return this.configuracionService.updateMesa(id, dto);
  }

  // ─── PERSONAL ───
  @Post('personal')
  createPersonal(@Body() dto: CreatePersonalDto) {
    return this.configuracionService.createPersonal(dto);
  }

  @Get('personal')
  findAllPersonal() {
    return this.configuracionService.findAllPersonal();
  }

  @Patch('personal/:id')
  updatePersonal(@Param('id', ParseIntPipe) id: number, @Body() dto: Partial<CreatePersonalDto>) {
    return this.configuracionService.updatePersonal(id, dto);
  }

  @Delete('personal/:id')
  deactivatePersonal(@Param('id', ParseIntPipe) id: number) {
    return this.configuracionService.deactivatePersonal(id);
  }

  // ─── ROLES ───
  @Get('roles')
  findAllRoles() {
    return this.configuracionService.findAllRoles();
  }

  // ─── TURNOS ───
  @Post('turnos/abrir')
  abrirTurno(@Body() dto: AbrirTurnoDto, @Req() req: any) {
    return this.configuracionService.abrirTurno(dto, req.user.sub);
  }

  @Post('turnos/:id/cerrar')
  cerrarTurno(@Param('id', ParseIntPipe) id: number) {
    return this.configuracionService.cerrarTurno(id);
  }

  @Get('turnos/activo')
  getTurnoActivo(@Req() req: any) {
    return this.configuracionService.getTurnoActivo(req.user.sub);
  }
}
