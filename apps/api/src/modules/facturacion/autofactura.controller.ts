import { Body, Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { AutofacturaService } from './autofactura.service';
import { ReceptorCfdiDto } from './dto/cfdi.dto';

function extractClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip ?? req.socket?.remoteAddress ?? 'unknown';
}

@Controller('facturacion/publico')
export class AutofacturaController {
  constructor(private readonly autofacturaService: AutofacturaService) {}

  @Public()
  @Get('autofactura/:token')
  consultarTicket(@Param('token') token: string, @Req() req: Request) {
    return this.autofacturaService.consultarTicketPublico(token, extractClientIp(req));
  }

  @Public()
  @Post('autofactura/:token/emitir')
  emitirDesdeQr(@Param('token') token: string, @Body() dto: ReceptorCfdiDto, @Req() req: Request) {
    return this.autofacturaService.emitirDesdeAutofactura(token, dto, extractClientIp(req));
  }

  @Public()
  @Get('descarga/:downloadToken/xml')
  async descargarXmlPublico(@Param('downloadToken') downloadToken: string, @Res() res: Response) {
    const file = await this.autofacturaService.obtenerArchivoPublico(downloadToken, 'xml');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.content);
  }

  @Public()
  @Get('descarga/:downloadToken/pdf')
  async descargarPdfPublico(@Param('downloadToken') downloadToken: string, @Res() res: Response) {
    const file = await this.autofacturaService.obtenerArchivoPublico(downloadToken, 'pdf');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.content);
  }
}
