import { Controller, Get, Patch, Post, Param, Body, UseGuards, Req, ParseIntPipe } from '@nestjs/common';
import { CocinaService } from './cocina.service';
import { AuthGuard } from '../auth/auth.guard';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';

@UseGuards(AuthGuard)
@Controller('cocina')
export class CocinaController {
  constructor(private readonly cocinaService: CocinaService) {}

  @RequirePermissions('cocina:ver')
  @Get('tickets')
  getTickets() {
    return this.cocinaService.getTicketsActivos();
  }

  @RequirePermissions('cocina:operar')
  @Patch('detalles/:id/estado')
  updateEstado(@Param('id') id: string, @Body('estado') estado: string, @Req() req: any) {
    // Nota: El id podria ser bigint, asi que lo pasamos como string y lo parseamos en el servicio
    return this.cocinaService.updateEstadoDetalle(id as any, estado, req.user.sub);
  }

  @RequirePermissions('cocina:operar')
  @Post('tickets/:ordenId/rondas/:n/bump')
  bumpRonda(@Param('ordenId') ordenId: string, @Param('n', ParseIntPipe) ronda: number, @Req() req: any) {
    return this.cocinaService.bumpRonda(ordenId, ronda, req.user.sub);
  }
}
