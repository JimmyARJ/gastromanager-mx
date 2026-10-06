import { Injectable } from '@nestjs/common';
import { Subject, Observable } from 'rxjs';
import { filter, map } from 'rxjs/operators';

export interface RealtimeEvent {
  tenantId: string;
  type: string;
  payload: any;
}

@Injectable()
export class RealtimeService {
  private events$ = new Subject<RealtimeEvent>();

  emit(tenantId: string, type: string, payload: any) {
    this.events$.next({ tenantId, type, payload });
  }

  subscribe(tenantId: string): Observable<any> {
    return this.events$.asObservable().pipe(
      filter(event => event.tenantId === tenantId),
      map(event => ({ data: { type: event.type, payload: event.payload } }))
    );
  }
}