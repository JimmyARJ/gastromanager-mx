import {
  Controller,
  Get,
  Patch,
  Post,
  Param,
  Body,
  UseGuards,
  Req,
  ParseIntPipe,
} from '@nestjs/common';
import { IsIn, IsString } from 'class-validator';
import { CocinaService } from './cocina.service';
import { AuthGuard } from '../auth/auth.guard';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';

export class UpdateEstadoDetalleDto {
  @IsString()
  @IsIn([
    'PENDIENTE',
    'PREPARANDO',
    'LISTO',
    'SERVIDO',
    'pendiente',
    'preparando',
    'listo',
    'servido',
    'entregado',
  ])
  estado: string;
}

@UseGuards(AuthGuard)
@Controller('cocina')
export class CocinaController {
  constructor(private readonly cocinaService: CocinaService) {}

  @RequirePermissions('cocina:ver')
  @Get('tickets')
  getTickets() {
    return this.cocinaService.getTicketsActivos();
  }

  @RequirePermissions('cocina:ver')
  @Get('pendientes')
  getPendientes() {
    return this.cocinaService.getTicketsActivos();
  }

  @RequirePermissions('cocina:operar')
  @Patch('detalles/:id/estado')
  updateEstado(
    @Param('id') id: string,
    @Body() dto: UpdateEstadoDetalleDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.cocinaService.updateEstadoDetalle(id, dto.estado, req.user.sub);
  }

  @RequirePermissions('cocina:operar')
  @Post('tickets/:ordenId/rondas/:n/bump')
  bumpRonda(
    @Param('ordenId') ordenId: string,
    @Param('n', ParseIntPipe) ronda: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.cocinaService.bumpRonda(ordenId, ronda, req.user.sub);
  }
}
