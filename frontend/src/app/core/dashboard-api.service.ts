import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface MetricsResponse {
  requests: number;
  p50_ms: number | null;
  p95_ms: number | null;
  spend_inr: number;
  error_rate: number;
  cache_hit_rate: number;
  trace_queue_drops: number;
  [key: string]: unknown;
}

export interface ProviderHealth {
  provider: string;
  status: string;
  detail: string;
  latency_ms: number | null;
  circuit: string;
  activity_24h?: {
    requests?: number;
    fallbacks?: number;
    error_rate?: number;
    avg_latency_ms?: number | null;
  };
}

export interface ProviderHealthResponse {
  providers: ProviderHealth[];
  checked_at?: string;
}

@Injectable({ providedIn: 'root' })
export class DashboardApiService {
  private readonly http = inject(HttpClient);

  metrics(start: Date, end: Date): Observable<MetricsResponse> {
    const params = new HttpParams()
      .set('start_time', start.toISOString())
      .set('end_time', end.toISOString());
    return this.http.get<MetricsResponse>('/api/metrics', { params, withCredentials: true });
  }

  providerHealth(): Observable<ProviderHealthResponse> {
    return this.http.get<ProviderHealthResponse>('/api/providers/health', {
      withCredentials: true,
    });
  }

  systemStatus(): Observable<Record<string, unknown>> {
    return this.http.get<Record<string, unknown>>('/api/system/status', {
      withCredentials: true,
    });
  }
}
