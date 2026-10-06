import { Controller, Sse, Req, UseGuards, Query } from '@nestjs/common';
import { RealtimeService } from './realtime.service';
import { AuthGuard } from '../auth/auth.guard';
import { Observable } from 'rxjs';

@Controller('realtime')
export class RealtimeController {
  constructor(private realtime: RealtimeService) {}

  // Usamos AuthGuard nativo, EventSource pasará las cookies (donde viaja el token jwt)
  @UseGuards(AuthGuard)
  @Sse('stream')
  stream(@Req() req: any, @Query('tenantId') queryTenantId: string): Observable<any> {
    // EventSource de navegador no permite custom headers facil, aceptamos por query o header
    const tenantId = req.headers['x-tenant-id'] || queryTenantId;
    return this.realtime.subscribe(tenantId);
  }
}