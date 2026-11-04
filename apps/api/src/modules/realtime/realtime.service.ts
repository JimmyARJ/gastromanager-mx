import { Injectable } from '@nestjs/common';
import { Subject, Observable } from 'rxjs';
import { filter, map } from 'rxjs/operators';

export interface RealtimeEvent {
  tenantId: string;
  type: string;
  payload: Record<string, unknown>;
}

export interface SseMessageEvent {
  data: {
    type: string;
    payload: Record<string, unknown>;
  };
}

@Injectable()
export class RealtimeService {
  private readonly events$ = new Subject<RealtimeEvent>();

  emit(tenantId: string, type: string, payload: Record<string, unknown>): void {
    this.events$.next({ tenantId, type, payload });
  }

  subscribe(tenantId: string): Observable<SseMessageEvent> {
    return this.events$.asObservable().pipe(
      filter((event) => event.tenantId === tenantId),
      map((event) => ({ data: { type: event.type, payload: event.payload } })),
    );
  }
}
