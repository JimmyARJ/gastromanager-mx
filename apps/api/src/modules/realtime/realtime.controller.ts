import { Controller, Sse, Req, UseGuards } from '@nestjs/common';
import { Observable } from 'rxjs';
import { RealtimeService, SseMessageEvent } from './realtime.service';
import { AuthGuard } from '../auth/auth.guard';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';

@Controller('realtime')
export class RealtimeController {
  constructor(private readonly realtime: RealtimeService) {}

  @UseGuards(AuthGuard)
  @RequirePermissions('ordenes:ver')
  @Sse('stream')
  stream(@Req() req: AuthenticatedRequest): Observable<SseMessageEvent> {
    // El tenant sale ÚNICAMENTE del JWT verificado, nunca de headers o query params del cliente
    return this.realtime.subscribe(req.user.tenantId);
  }
}
