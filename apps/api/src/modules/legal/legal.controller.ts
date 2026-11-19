import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';
import { AceptarDocumentosDto, PublicarVersionLegalDto } from './dto/legal.dto';
import { LegalService } from './legal.service';

@Controller('legal')
export class LegalController {
  constructor(private readonly legalService: LegalService) {}

  @Public()
  @Get('documentos-vigentes')
  obtenerVigentes() {
    return this.legalService.obtenerDocumentosVigentes();
  }

  @RequirePermissions('ordenes:ver')
  @Get('estado')
  obtenerEstado(@Req() req: AuthenticatedRequest) {
    return this.legalService.obtenerEstado(req.user.tenantId);
  }

  @RequirePermissions('ordenes:ver')
  @Post('aceptar')
  aceptar(@Req() req: AuthenticatedRequest, @Body() dto: AceptarDocumentosDto) {
    const forwarded = req.headers['x-forwarded-for'];
    const ipAddress =
      typeof forwarded === 'string'
        ? forwarded.split(',')[0].trim()
        : (req.ip ?? req.socket?.remoteAddress ?? undefined);
    const userAgent =
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

    return this.legalService.aceptarDocumentos(req.user.tenantId, req.user.sub, dto.documentos, {
      ipAddress,
      userAgent,
    });
  }

  @RequirePermissions('personal:admin')
  @Get('historial')
  historial(@Req() req: AuthenticatedRequest) {
    return this.legalService.obtenerHistorialTenant(req.user.tenantId);
  }

  @RequirePermissions('personal:admin')
  @Post('versiones')
  publicarVersion(@Req() req: AuthenticatedRequest, @Body() dto: PublicarVersionLegalDto) {
    return this.legalService.publicarNuevaVersion(req.user.sub, req.user.tenantId, dto);
  }
}
