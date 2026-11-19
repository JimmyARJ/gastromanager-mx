import { Controller, Get, Query, Req, Res } from '@nestjs/common';
import { Response } from 'express';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';
import { CfdiExportService } from './cfdi-export.service';

@Controller('facturacion/exportacion')
export class CfdiExportController {
  constructor(private readonly exportService: CfdiExportService) {}

  @RequirePermissions('facturacion:ver')
  @Get('mensual')
  async exportarMensual(
    @Req() req: AuthenticatedRequest,
    @Query('anio') anio: string,
    @Query('mes') mes: string,
    @Res() res: Response,
  ) {
    const result = await this.exportService.exportarMensualZip(
      req.user.tenantId,
      Number(anio),
      mes ?? '',
      req.user.sub,
    );
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(result.buffer);
  }
}
