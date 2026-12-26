import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DecimalPipe, PercentPipe } from '@angular/common';
import { finalize } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { DashboardApiService, DashboardMetrics, ProviderHealth } from '../../core/dashboard-api.service';

type RangePreset = '1h' | '24h' | '7d' | '30d';
@Component({
 selector: 'tomato-overview', standalone: true,
 imports: [DecimalPipe, PercentPipe, MatButtonModule, MatCardModule, MatProgressSpinnerModule],
 templateUrl: './overview.component.html', styleUrl: './overview.component.scss',
 changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverviewComponent {
 private readonly api = inject(DashboardApiService);
 readonly loading = signal(false); readonly error = signal('');
 readonly metrics = signal<DashboardMetrics | null>(null);
 readonly providers = signal<ProviderHealth[]>([]); readonly providerError = signal('');
 readonly selectedRange = signal<RangePreset>('24h');
 readonly rangeLabel = signal('Last 24 hours');
 constructor() { this.refresh(); }
 setRange(range: RangePreset): void {
  this.selectedRange.set(range);
  this.rangeLabel.set(({ '1h':'Last hour', '24h':'Last 24 hours', '7d':'Last 7 days', '30d':'Last 30 days' })[range]);
  this.refresh();
 }
 refresh(): void {
  const end = new Date(), durations: Record<RangePreset, number> = {
   '1h':3600000, '24h':86400000, '7d':604800000, '30d':2592000000
  };
  this.loading.set(true); this.error.set('');
  this.api.metrics(new Date(end.getTime()-durations[this.selectedRange()]), end)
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