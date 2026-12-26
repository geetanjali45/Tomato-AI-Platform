import { Injectable, inject } from '@angular/core';
import { Observable, defer, from } from 'rxjs';
import { ApiService } from './services/api.service';

export interface DashboardMetrics {
  requests: number; p50_ms: number | null; p95_ms: number | null;
  spend_inr: number; error_rate: number; cache_hit_rate: number; trace_queue_drops: number;
}
export interface ProviderHealth {
  provider: string; status: string; detail: string; latency_ms: number | null; circuit: string;
  activity_24h?: { requests?: number; fallbacks?: number; error_rate?: number; avg_latency_ms?: number | null };
}
@Injectable({ providedIn: 'root' })
export class DashboardApiService {
  private readonly api = inject(ApiService);
  metrics(start: Date, end: Date): Observable<DashboardMetrics> {
    const params = new URLSearchParams({ start_time: start.toISOString(), end_time: end.toISOString() });
    return defer(() => from(this.api.get<DashboardMetrics>('/api/metrics?' + params.toString())));
  }
  providerHealth(): Observable<{ providers: ProviderHealth[] }> {
    return defer(() => from(this.api.get<{ providers: ProviderHealth[] }>('/api/providers/health')));
  }
  systemStatus(): Observable<Record<string, unknown>> {
    return defer(() => from(this.api.get<Record<string, unknown>>('/api/system/status')));
  }
}