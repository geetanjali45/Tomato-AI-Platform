import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { DecimalPipe, PercentPipe } from '@angular/common';
import { finalize } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { DashboardApiService, DashboardMetrics, ProviderHealth } from '../../core/dashboard-api.service';
import { TimeRangeService } from '../../core/services/time-range.service';

type RangePreset = '1h' | '24h' | '7d' | '30d';
@Component({
 selector: 'tomato-overview', standalone: true,
 imports: [DecimalPipe, PercentPipe, MatButtonModule, MatCardModule, MatProgressSpinnerModule],
 templateUrl: './overview.component.html', styleUrl: './overview.component.scss',
 changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverviewComponent {
 private readonly api = inject(DashboardApiService);
 private readonly timeRange = inject(TimeRangeService);
 readonly loading = signal(false); readonly error = signal('');
 readonly metrics = signal<DashboardMetrics | null>(null);
 readonly providers = signal<ProviderHealth[]>([]); readonly providerError = signal('');
 readonly selectedRange = computed<RangePreset>(() => (this.timeRange.range().preset || '24h') as RangePreset);
 readonly rangeLabel = computed(() => this.timeRange.range().label);
 constructor() { effect(() => { this.timeRange.range(); this.refresh(); }); }
 setRange(range: RangePreset): void {
  this.timeRange.setPreset(range);
 }
 refresh(): void {
  const range = this.timeRange.range();
  this.loading.set(true); this.error.set('');
  this.api.metrics(range.start, range.end)
   .pipe(finalize(() => this.loading.set(false)))
   .subscribe({ next: value => this.metrics.set(value), error: e => this.error.set(e?.error?.detail || e?.message || 'Metrics could not be loaded.') });
 }
 checkProviders(): void {
  this.providerError.set('');
  this.api.providerHealth().subscribe({
   next: result => this.providers.set(Array.isArray(result.providers) ? result.providers : []),
   error: e => this.providerError.set(e?.error?.detail || e?.message || 'Provider health check failed.')
  });
 }
 formatLatency(value: number | null): string {
  if (value === null || !Number.isFinite(Number(value))) return '—';
  return Number(value)<1000 ? `${Number(value).toFixed(0)} ms` : `${(Number(value)/1000).toFixed(2)} s`;
 }
 formatInr(value: number): string {
  return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(value));
 }
}