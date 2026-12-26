import { Component, ElementRef, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TimeRangeService } from '../../core/services/time-range.service';
import { ActivatedRoute, Router } from '@angular/router';

interface Trace {
  id: string | number;
  team_id: number;
  created_at: string;
  route?: string | null;
  provider?: string | null;
  input_tokens?: number;
  output_tokens?: number;
  cost_inr?: number;
  latency_ms?: number;
  error?: string | null;
  cache_hit?: boolean;
  fallback?: boolean;
  ab_arm?: string | null;
  route_log?: unknown;
}
interface TraceAttempt { provider: string; reason: string; summary: string; description: string; }
interface TraceOutcome { label: string; description: string; attempts: TraceAttempt[]; }
type SortField = 'created_at' | 'route' | 'provider' | 'cost_inr' | 'latency_ms';
type SortDirection = 'asc' | 'desc';

@Component({
  selector: 'app-traces',
  standalone: true,
  imports: [CommonModule, MatButtonModule],
  templateUrl: './traces.component.html',
})
export class TracesComponent {
  @ViewChild('traceDrawer') traceDrawer?: ElementRef<HTMLDialogElement>;

  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly timeRange = inject(TimeRangeService);

  readonly loading = signal(false);
  readonly error = signal('');
  readonly allTraces = signal<Trace[]>([]);
  readonly search = signal('');
  readonly pageSize = signal(25);
  readonly page = signal(1);
  readonly sortField = signal<SortField>('created_at');
  readonly sortDirection = signal<SortDirection>('desc');
  readonly activeTraceId = signal<string | number | null>(null);
  private requestSequence = 0;

  readonly filteredTraces = computed(() => {
    const query = this.search().trim().toLowerCase();
    const rows = this.allTraces().filter(trace =>
      (String(trace.id) + ' ' + trace.team_id + ' ' + (trace.route || '') + ' ' + (trace.provider || '') + ' ' + (trace.error || '')).toLowerCase().includes(query),
    );
    const field = this.sortField();
    const direction = this.sortDirection() === 'asc' ? 1 : -1;
    rows.sort((left, right) => {
      const a = left[field];
      const b = right[field];
      const comparison = typeof a === 'number' && typeof b === 'number'
        ? a - b
        : String(a ?? '').localeCompare(String(b ?? ''));
      return comparison * direction;
    });
    return rows;
  });

  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filteredTraces().length / this.pageSize())));
  pageCountLabel(): string { return this.allTraces().length >= 500 && this.filteredTraces().length >= 500 ? '…' : String(this.pageCount()); }
  readonly pageRows = computed(() => {
    const page = Math.min(this.page(), this.pageCount());
    const start = (page - 1) * this.pageSize();
    return this.filteredTraces().slice(start, start + this.pageSize());
  });
  readonly pageSummary = computed(() => {
    const total = this.filteredTraces().length;
    if (!total) return '0–0 of 0';
    const start = (Math.min(this.page(), this.pageCount()) - 1) * this.pageSize() + 1;
    const end = Math.min(total, start + this.pageSize() - 1);
    const unknownTotal = this.allTraces().length >= 500 && total >= 500;
    return start.toLocaleString() + '–' + end.toLocaleString() + ' of ' +
      (unknownTotal ? '500+' : total.toLocaleString());
  });
  readonly selectedTrace = computed(() => {
    const id = this.activeTraceId();
    return id === null ? null : this.allTraces().find(trace => String(trace.id) === String(id)) || null;
  });
  readonly selectedOutcome = computed(() => {
    const trace = this.selectedTrace();
    return trace ? this.traceOutcome(trace) : null;
  });
  readonly detailFields = computed(() => {
    const trace = this.selectedTrace();
    if (!trace) return [];
    return [
      { label: 'Trace ID', value: String(trace.id) },
      { label: 'Time', value: new Date(trace.created_at).toLocaleString() },
      { label: 'Team', value: '#' + Number(trace.team_id) },
      { label: 'Route', value: trace.route || '—' },
      { label: 'Provider path', value: trace.provider || (trace.error ? 'Not selected before provider routing' : 'Not recorded') },
      { label: 'Input tokens', value: Number(trace.input_tokens || 0).toLocaleString() },
      { label: 'Output tokens', value: Number(trace.output_tokens || 0).toLocaleString() },
      { label: 'Cost', value: this.formatTraceCost(trace.provider, trace.cost_inr) },
      { label: 'Total latency', value: this.formatLatency(trace.latency_ms) },
      { label: 'Cache', value: trace.cache_hit ? 'Hit' : 'Miss' },
      { label: 'Fallback', value: trace.fallback ? 'Yes' : 'No' },
      { label: 'A/B arm', value: trace.ab_arm || '—' },
      { label: 'Result', value: this.traceOutcome(trace).label },
    ];
  });

  constructor() {
    this.route.queryParamMap.subscribe(params=>{const linkedTrace=params.get('trace');if(linkedTrace){this.activeTraceId.set(linkedTrace);const trace=this.allTraces().find(item=>String(item.id)===linkedTrace);if(trace)this.openTraceDetails(trace)}else if(this.activeTraceId()!==null){this.activeTraceId.set(null);this.traceDrawer?.nativeElement.close()}});
    effect(() => {
      if (this.auth.canRead()) {
        this.timeRange.range();
        void this.loadTraces();
      }
    });
  }

  async loadTraces(): Promise<void> {
    if (!this.auth.canRead()) return;
    const sequence = ++this.requestSequence;
    this.loading.set(true);
    this.error.set('');
    try {
      const response = await this.api.get<Trace[] | { traces?: Trace[] }>(this.timeRange.urlFor('/api/traces?limit=500'));
      if (sequence !== this.requestSequence) return;
      const traces = Array.isArray(response) ? response : (Array.isArray(response.traces) ? response.traces : []);
      this.allTraces.set(traces);
      this.page.set(1);
      if (this.activeTraceId() !== null && traces.some(trace => String(trace.id) === String(this.activeTraceId()))) {
        queueMicrotask(() => { if (this.traceDrawer && !this.traceDrawer.nativeElement.open) this.traceDrawer.nativeElement.showModal(); });
      }
      if (this.activeTraceId() !== null && !traces.some(trace => String(trace.id) === String(this.activeTraceId()))) {
        this.activeTraceId.set(null);
        this.traceDrawer?.nativeElement.close();
      }
    } catch (error) {
      if (sequence === this.requestSequence) this.error.set(error instanceof Error ? error.message : String(error));
    } finally {
      if (sequence === this.requestSequence) this.loading.set(false);
    }
  }

  setSearch(value: string): void { this.search.set(value); this.page.set(1); }
  setPageSize(value: string): void {
    const size = Number(value);
    if ([10, 25, 50, 100].includes(size)) { this.pageSize.set(size); this.page.set(1); }
  }
  goToPage(value: number): void { this.page.set(Math.max(1, Math.min(this.pageCount(), value))); }

  sortBy(field: SortField): void {
    if (this.sortField() === field) this.sortDirection.update(direction => direction === 'asc' ? 'desc' : 'asc');
    else { this.sortField.set(field); this.sortDirection.set(field === 'created_at' ? 'desc' : 'asc'); }
    this.page.set(1);
  }

  isActive(trace: Trace): boolean { return String(trace.id) === String(this.activeTraceId()); }
  sortIndicator(field: SortField): string {
    return this.sortField() === field ? (this.sortDirection() === 'asc' ? '↑' : '↓') : '↕';
  }

  openTraceDetails(trace: Trace): void {
    const id=String(trace.id);
    this.activeTraceId.set(id);
    if(this.route.snapshot.queryParamMap.get('trace')!==id)void this.router.navigate([], {relativeTo:this.route,queryParams:{trace:id},queryParamsHandling:'merge',replaceUrl:true});
    if(this.traceDrawer&&!this.traceDrawer.nativeElement.open)this.traceDrawer.nativeElement.showModal();
  }
  closeTraceDetails(): void {
    this.traceDrawer?.nativeElement.close();
    this.activeTraceId.set(null);
    if(this.route.snapshot.queryParamMap.has('trace'))void this.router.navigate([], {relativeTo:this.route,queryParams:{trace:null},queryParamsHandling:'merge',replaceUrl:true});
  }
  onRowKeydown(event: KeyboardEvent, trace: Trace): void {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.openTraceDetails(trace); }
  }

  traceTime(trace: Trace): string {
    return new Date(trace.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  traceTimestamp(trace: Trace): string { return new Date(trace.created_at).toLocaleString(); }
  formatNumber(value: unknown): string {
    const number = Number(value);
    return Number.isFinite(number) ? number.toLocaleString() : '0';
  }
  formatLatency(value: unknown): string {
    if (value === null || value === undefined || value === '') return '—';
    const latency = Number(value);
    if (!Number.isFinite(latency)) return '—';
    return latency >= 1000 ? (latency / 1000).toFixed(2) + ' s' : Math.round(latency) + ' ms';
  }
  formatTraceCost(provider: string | null | undefined, value: unknown): string {
    const formatted = this.formatInr(value);
    const amount = Number(value);
    return !Number.isFinite(amount) || amount === 0 || provider === 'openrouter' ? formatted : '≈' + formatted;
  }
  providerPath(trace: Trace): string {
    return trace.provider ? trace.provider.split(',').join(' → ') : trace.error ? 'No provider call was made for this trace.' : 'Provider: not recorded';
  }

  traceOutcome(trace: Trace): TraceOutcome {
    if (!trace.error) {
      const skipped = trace.fallback ? this.parseRouteAttempts(trace.route_log) : [];
      return {
        label: trace.cache_hit ? 'Cached' : trace.fallback ? 'Fallback OK' : 'Success',
        description: trace.cache_hit ? 'A team-scoped cached response was returned.' :
          trace.fallback ? (skipped.length ? 'Earlier providers were skipped; ' + (trace.provider || 'a fallback provider') + ' completed the request.' : 'The selected provider failed; a fallback provider completed the request.') :
          'The request completed successfully.',
        attempts: skipped,
      };
    }

    const error = String(trace.error);
    const attempts = this.parseRouteAttempts(error);
    if (attempts.length && attempts.length === error.split(/\s*;\s*/).length) {
      return {
        label: 'Providers failed',
        description: 'Every provider attempted for this request failed or was unavailable. The attempt breakdown below shows why each route was skipped or rejected.',
        attempts,
      };
    }

    const known: Record<string, [string, string]> = {
      blocked_topic: ['Policy blocked', 'The team’s blocked-topic policy rejected this request before provider routing.'],
      rate_limit_exceeded: ['Request rate limited', 'The API key exceeded its per-minute request limit. No provider request was made.'],
      budget_exceeded: ['Budget exceeded', 'The team’s token or INR budget could not reserve capacity for this request. No provider request was made.'],
      token_budget_exceeded: ['Token budget exceeded', 'The team’s token budget was exhausted before provider routing.'],
      provider_unavailable: ['No provider available', 'No configured provider was available to handle this request.'],
      schema_validation_failed: ['Schema validation failed', 'The model response did not satisfy the requested JSON Schema after the single repair attempt.'],
      stream_interrupted: ['Stream interrupted', 'The provider stream ended before the gateway could complete the response.'],
      invalid_provider_response: ['Invalid provider response', 'The provider response could not be parsed as a valid chat completion.'],
    };
    const fallback = known[error] || [error.replace(/_/g, ' ').replace(/^\w/, value => value.toUpperCase()), 'The request failed with diagnostic code "' + error + '".'];
    return { label: fallback[0], description: fallback[1], attempts: [] };
  }

  private parseRouteAttempts(summary: unknown): TraceAttempt[] {
    return String(summary || '').split(/\s*;\s*/).map(part => {
      const match = part.match(/^([^:;]+):\s*(.+)$/);
      if (!match) return null;
      const reason = match[2];
      let label = reason;
      let description = 'The provider did not complete this request.';
      if (/circuit open/i.test(reason)) { label = 'Circuit breaker open'; description = 'The provider was skipped while its circuit breaker is open after repeated failures.'; }
      else if (/HTTP 429/i.test(reason)) { label = 'Rate limited · HTTP 429'; description = 'The provider rejected the request because its rate limit was reached.'; }
      else if (/HTTP 5\d\d/i.test(reason)) { label = 'Provider error · ' + reason; description = 'The provider returned a server error; the gateway continued through its configured route.'; }
      else if (/HTTP \d+/i.test(reason)) { label = 'Provider rejected · ' + reason; description = 'The provider rejected the request and no successful response was received.'; }
      else if (/timeout/i.test(reason)) { label = 'Provider timed out'; description = 'The provider did not respond before the gateway timeout.'; }
      else if (/networkerror|remoteprotocolerror/i.test(reason)) { label = 'Connection failed'; description = 'The gateway could not complete its connection to this provider.'; }
      else if (/chaos injection/i.test(reason)) { label = 'Request-scoped failure injection'; description = 'The provider was intentionally failed by the request chaos-test header.'; }
      else if (/unavailable/i.test(reason)) { label = 'Provider unavailable'; description = 'The provider could not accept this request.'; }
      return { provider: match[1].trim(), reason, summary: label, description };
    }).filter((item): item is TraceAttempt => item !== null);
  }

  private formatInr(value: unknown): string {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '—';
    if (amount === 0) return '₹0.00';
    if (Math.abs(amount) < 0.0000005) return '<₹0.000001';
    if (Math.abs(amount) < 0.01) return '₹' + amount.toFixed(6);
    if (Math.abs(amount) < 1) return '₹' + amount.toFixed(4);
    return '₹' + amount.toFixed(2);
  }
}
