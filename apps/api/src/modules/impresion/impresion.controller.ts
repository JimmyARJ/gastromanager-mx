import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Param,
  Body,
  Query,
  Req,
  Headers,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import { ImpresionService } from './impresion.service';
import {
  CreateImpresoraDto,
  UpdateImpresoraDto,
  UpdateRuteoEstacionesDto,
  ReimprimirJobDto,
  CreateAgenteEmparejamientoDto,
  CanjearCodigoAgenteDto,
  AckPrintJobDto,
  HeartbeatAgenteDto,
} from './dto';
import { AuthGuard } from '../auth/auth.guard';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { AllowWhenSuspended } from '../../common/decorators/allow-when-suspended.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';

@UseGuards(AuthGuard)
@Controller('impresion')
export class ImpresionController {
  constructor(private readonly impresionService: ImpresionService) {}

  @RequirePermissions('impresoras:ver')
  @Get('impresoras')
  findAllImpresoras() {
    return this.impresionService.findAllImpresoras();
  }

  @RequirePermissions('impresoras:configurar')
  @Post('impresoras')
  createImpresora(@Body() dto: CreateImpresoraDto, @Req() req: AuthenticatedRequest) {
    return this.impresionService.createImpresora(dto, req.user.sub);
  }

  @RequirePermissions('impresoras:configurar')
  @Patch('impresoras/:id')
  updateImpresora(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateImpresoraDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.impresionService.updateImpresora(id, dto, req.user.sub);
  }

  @RequirePermissions('impresoras:configurar')
  @Delete('impresoras/:id')
  deleteImpresora(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.impresionService.deleteImpresora(id, req.user.sub);
  }

  @RequirePermissions('impresoras:ver')
  @Get('ruteo')
  getRuteoEstaciones() {
    return this.impresionService.getRuteoEstaciones();
  }

  @RequirePermissions('impresoras:configurar')
  @Put('ruteo')
  updateRuteoEstaciones(
    @Body() dto: UpdateRuteoEstacionesDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.impresionService.updateRuteoEstaciones(dto, req.user.sub);
  }

  @RequirePermissions('impresoras:ver')
  @Get('jobs')
  findAllJobs(@Query('estado') estado?: string) {
    return this.impresionService.findAllJobs(estado);
  }

  @RequirePermissions('impresoras:configurar')
  @Post('jobs/prueba/:impresoraId')
  encolarPrueba(
    @Param('impresoraId', ParseIntPipe) impresoraId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.impresionService.encolarPruebaImpresora(impresoraId, req.user.sub);
  }

  @AllowWhenSuspended()
  @RequirePermissions('ordenes:ver')
  @Post('jobs/ticket/:ordenId')
  encolarTicket(
    @Param('ordenId') ordenId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.impresionService.encolarTicketOrden(ordenId, req.user.sub, {
      esReimpresion: false,
    });
  }

  @AllowWhenSuspended()
  @RequirePermissions('turnos:cerrar')
  @Post('jobs/corte/:turnoId')
  encolarCorte(
    @Param('turnoId', ParseIntPipe) turnoId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.impresionService.encolarCorteTurno(turnoId, req.user.sub, {
      esReimpresion: false,
    });
  }

  @AllowWhenSuspended()
  @RequirePermissions('imprimir:reimprimir')
  @Post('jobs/reimprimir')
  reimprimir(@Body() dto: ReimprimirJobDto, @Req() req: AuthenticatedRequest) {
    return this.impresionService.reimprimir(dto, req.user.sub);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Administración de agentes de impresión (gerente / admin)
  // ──────────────────────────────────────────────────────────────────────────

  @RequirePermissions('impresoras:ver')
  @Get('agentes')
  listarAgentes() {
    return this.impresionService.listarAgentes();
  }

  @RequirePermissions('impresoras:configurar')
  @Post('agentes/emparejamiento')
  crearEmparejamientoAgente(
    @Body() dto: CreateAgenteEmparejamientoDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.impresionService.crearEmparejamientoAgente(dto, req.user.sub);
  }

  @RequirePermissions('impresoras:configurar')
  @Post('agentes/:id/revocar')
  revocarAgente(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.impresionService.revocarAgente(id, req.user.sub);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Endpoints del Agente Local (autenticación por credencial hash SHA-256)
  // ──────────────────────────────────────────────────────────────────────────

  private extractAgentCredential(
    agentHeader?: string,
    authHeader?: string,
  ): string | undefined {
    if (agentHeader && agentHeader.trim()) {
      return agentHeader.trim();
    }
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return undefined;
  }

  @Public()
  @Post('agente/canjear')
  canjearCodigoAgente(@Body() dto: CanjearCodigoAgenteDto) {
    return this.impresionService.canjearCodigoAgente(dto);
  }

  @Public()
  @Get('agente/trabajo-pendiente')
  obtenerTrabajoPendiente(
    @Headers('x-print-agent-token') agentToken?: string,
    @Headers('authorization') authorization?: string,
  ) {
    const cred = this.extractAgentCredential(agentToken, authorization);
    return this.impresionService.obtenerTrabajoPendienteAgente(cred);
  }

  @Public()
  @Post('agente/jobs/:jobId/ack')
  confirmarTrabajoAgente(
    @Param('jobId') jobId: string,
    @Body() dto: AckPrintJobDto,
    @Headers('x-print-agent-token') agentToken?: string,
    @Headers('authorization') authorization?: string,
  ) {
    const cred = this.extractAgentCredential(agentToken, authorization);
    return this.impresionService.confirmarTrabajoAgente(cred, jobId, dto);
  }

  @Public()
  @Post('agente/heartbeat')
  registrarHeartbeatAgente(
    @Body() dto: HeartbeatAgenteDto,
    @Headers('x-print-agent-token') agentToken?: string,
    @Headers('authorization') authorization?: string,
  ) {
    const cred = this.extractAgentCredential(agentToken, authorization);
    return this.impresionService.registrarHeartbeatAgente(cred, dto);
  }
}
