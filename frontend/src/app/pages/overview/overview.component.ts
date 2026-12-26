import { Component, ElementRef, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TeamCredentialStore } from '../../core/services/team-credential-store.service';
import { ToastService } from '../../core/services/toast.service';

interface MetricPoint { label: string; requests: number; errors: number; spend_inr: number; }
interface MetricsResponse {
  requests: number;
  p50_ms: number | null;
  p95_ms: number | null;
  spend_inr: number;
  error_rate: number;
  cache_hit_rate: number;
  trace_queue_drops: number;
  series?: MetricPoint[];
  spend_by_team_chart?: Array<{ team_name: string; spend_inr: number }>;
}
interface ProviderHealth {
  provider: string;
  detail: string;
  latency_ms: number;
  circuit: string;
  status: string;
  activity_24h?: { requests?: number; fallbacks?: number; avg_latency_ms?: number | null };
}
interface SystemStatus {
  enabled: boolean;
  environment_allows: boolean;
  active_api_keys: number;
  key_issuance_enabled: boolean;
  public_app_access: boolean;
}
type Preset = '1h' | '24h' | '7d' | '30d';
type SystemAction = 'pause' | 'resume' | 'disable_keys' | 'enable_issuance';
interface TimeRange { start: Date; end: Date; label: string; preset: Preset | ''; }
interface ActionDetails { title: string; description: string; phrase: string; confirmLabel: string; }

@Component({
  selector: 'app-overview',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatCardModule],
  templateUrl: './overview.component.html',
})
export class OverviewComponent {
  @ViewChild('systemActionDialog') systemActionDialog?: ElementRef<HTMLDialogElement>;

  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  private readonly teamCredentials = inject(TeamCredentialStore);
  private readonly toast = inject(ToastService);

  readonly loading = signal(false);
  readonly error = signal('');
  readonly metrics = signal<MetricsResponse | null>(null);
  readonly providerHealth = signal<ProviderHealth[]>([]);
  readonly providerHealthLoading = signal(false);
  readonly providerHealthError = signal('');
  readonly providerHealthCheckedAt = signal<number | null>(null);
  readonly systemStatus = signal<SystemStatus | null>(null);
  readonly systemControlStatus = signal('');
  readonly showCustomRange = signal(false);
  readonly pendingAction = signal<SystemAction | null>(null);
  readonly confirmationText = signal('');

  customStart = '';
  customEnd = '';

  readonly presets: Array<{ value: Preset; label: string; duration: number; rangeLabel: string }> = [
    { value: '1h', label: '1H', duration: 3600000, rangeLabel: 'Last hour' },
    { value: '24h', label: '24H', duration: 86400000, rangeLabel: 'Last 24 hours' },
    { value: '7d', label: '7D', duration: 604800000, rangeLabel: 'Last 7 days' },
    { value: '30d', label: '30D', duration: 2592000000, rangeLabel: 'Last 30 days' },
  ];

  readonly range = signal<TimeRange>(this.defaultRange());
  readonly series = computed(() => this.metrics()?.series || []);
  readonly teamSpend = computed(() => (this.metrics()?.spend_by_team_chart || []).filter(team => Number(team.spend_inr) > 0));
  readonly maxTeamSpend = computed(() => Math.max(...this.teamSpend().map(team => Number(team.spend_inr) || 0), 0));
  readonly requestTotal = computed(() => this.series().reduce((sum, point) => sum + (Number(point.requests) || 0), 0));
  readonly errorTotal = computed(() => this.series().reduce((sum, point) => sum + (Number(point.errors) || 0), 0));
  readonly spendTotal = computed(() => this.series().reduce((sum, point) => sum + (Number(point.spend_inr) || 0), 0));
  readonly requestPath = computed(() => this.makePath(this.series().map(point => Number(point.requests) || 0)));
  readonly errorPath = computed(() => this.makePath(this.series().map(point => Number(point.errors) || 0)));
  readonly spendPath = computed(() => this.makePath(this.series().map(point => Number(point.spend_inr) || 0)));
  readonly actionDetails = computed<ActionDetails | null>(() => {
    const action = this.pendingAction();
    return action ? this.actionSettings[action] : null;
  });

  private readonly actionSettings: Record<SystemAction, ActionDetails> = {
    pause: {
      phrase: 'PAUSE GATEWAY', title: 'Pause all gateway traffic',
      description: 'New chat-completion requests will receive HTTP 503. Existing in-flight requests may finish.',
      confirmLabel: 'Pause gateway',
    },
    resume: {
      phrase: 'RESUME GATEWAY', title: 'Resume gateway traffic',
      description: 'New requests will be accepted again, subject to team keys, budgets, and policies.',
      confirmLabel: 'Resume gateway',
    },
    disable_keys: {
      phrase: 'DISABLE ALL API KEYS', title: 'Disable every API key',
      description: 'Every currently active key will stop authenticating immediately. Create replacement keys for teams that should regain access.',
      confirmLabel: 'Disable all keys',
    },
    enable_issuance: {
      phrase: 'ENABLE KEY ISSUANCE', title: 'Allow new API keys',
      description: 'New keys can be created again. Previously disabled keys stay disabled.',
      confirmLabel: 'Resume key issuance',
    },
  };

  constructor() {
    this.restoreProviderHealth();
    effect(() => {
      if (this.auth.canRead()) {
        this.auth.isAdminAuthenticated();
        void this.refresh();
      }
    });
  }

  async refresh(): Promise<void> {
    if (!this.auth.canRead()) return;
    this.loading.set(true);
    this.error.set('');
    const tasks: Promise<void>[] = [this.loadMetrics()];
    if (this.auth.isAdminAuthenticated()) tasks.push(this.loadSystemStatus());
    await Promise.allSettled(tasks);
    this.loading.set(false);
  }

  applyPreset(value: Preset): void {
    const preset = this.presets.find(item => item.value === value);
    if (!preset) return;
    const end = new Date();
    const start = new Date(end.getTime() - preset.duration);
    this.customStart = this.toLocalInput(start);
    this.customEnd = this.toLocalInput(end);
    this.showCustomRange.set(false);
    this.setRange(start, end, preset.rangeLabel, value);
  }

  toggleCustomRange(): void {
    if (!this.showCustomRange()) {
      this.customStart = this.toLocalInput(this.range().start);
      this.customEnd = this.toLocalInput(this.range().end);
    }
    this.showCustomRange.update(value => !value);
  }

  applyCustomRange(): void {
    const start = new Date(this.customStart);
    const end = new Date(this.customEnd);
    if (!this.customStart || !this.customEnd || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
      this.error.set('Choose a valid range with a start time before its end time.');
      return;
    }
    this.showCustomRange.set(false);
    this.setRange(start, end, start.toLocaleString() + ' – ' + end.toLocaleString(), '');
  }

  formatNumber(value: unknown): string {
    const number = Number(value);
    return Number.isFinite(number) ? number.toLocaleString() : '—';
  }

  formatInr(value: unknown): string {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '—';
    if (amount === 0) return '₹0.00';
    if (Math.abs(amount) < 0.0000005) return '<₹0.000001';
    if (Math.abs(amount) < 0.01) return '₹' + amount.toFixed(6);
    if (Math.abs(amount) < 1) return '₹' + amount.toFixed(4);
    return '₹' + amount.toFixed(2);
  }

  formatLatency(value: unknown): string {
    if (value === null || value === undefined || value === '') return '—';
    const latency = Number(value);
    if (!Number.isFinite(latency)) return '—';
    return latency >= 1000 ? (latency / 1000).toFixed(2) + ' s' : Math.round(latency) + ' ms';
  }

  formatPercent(value: unknown, digits: number): string {
    const number = Number(value);
    return Number.isFinite(number) ? (number * 100).toFixed(digits) + '%' : '—';
  }

  teamSpendWidth(value: number): number {
    const maximum = this.maxTeamSpend();
    return maximum > 0 ? Math.max(1, (Number(value) / maximum) * 100) : 0;
  }

  firstSeriesLabel(): string {
    const first = this.series()[0];
    return first ? new Date(first.label).toLocaleString() : '';
  }

  lastSeriesLabel(): string {
    const points = this.series();
    return points.length ? new Date(points[points.length - 1].label).toLocaleString() : '';
  }

  async checkProviderHealth(): Promise<void> {
    if (this.providerHealthLoading()) return;
    this.providerHealthLoading.set(true);
    this.providerHealthError.set('');
    try {
      const catalog = await this.api.get<{ providers?: unknown[] }>('/api/eval/providers');
      if (!Array.isArray(catalog.providers) || catalog.providers.length === 0) {
        throw new Error('No configured providers are available to check.');
      }
      const result = await this.api.get<{ providers?: ProviderHealth[] }>('/api/providers/health');
      const providers = Array.isArray(result.providers) ? result.providers : [];
      const checkedAt = Date.now();
      this.providerHealth.set(providers);
      this.providerHealthCheckedAt.set(checkedAt);
      try { localStorage.setItem('tomato-provider-health', JSON.stringify({ providers, checked_at: checkedAt })); }
      catch { /* Cached health is optional. */ }
      this.toast.success('Provider health and 24-hour routing activity refreshed.');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.providerHealthError.set(message);
      this.toast.error('Provider health check failed: ' + message);
    } finally {
      this.providerHealthLoading.set(false);
    }
  }

  openSystemAction(action: SystemAction): void {
    this.pendingAction.set(action);
    this.confirmationText.set('');
    this.systemActionDialog?.nativeElement.showModal();
  }

  cancelSystemAction(): void {
    this.systemActionDialog?.nativeElement.close();
    this.pendingAction.set(null);
    this.confirmationText.set('');
  }

  async confirmSystemAction(): Promise<void> {
    const action = this.pendingAction();
    const details = this.actionDetails();
    if (!action || !details || this.confirmationText().trim() !== details.phrase) return;
    this.systemActionDialog?.nativeElement.close();
    this.pendingAction.set(null);
    const requests: Record<SystemAction, { url: string; body: unknown }> = {
      pause: { url: '/api/system/gateway', body: { enabled: false, confirmation: 'PAUSE GATEWAY' } },
      resume: { url: '/api/system/gateway', body: { enabled: true, confirmation: 'RESUME GATEWAY' } },
      disable_keys: { url: '/api/system/keys/disable-all', body: { confirmation: 'DISABLE ALL API KEYS' } },
      enable_issuance: { url: '/api/system/keys/issuance', body: { enabled: true, confirmation: 'ENABLE KEY ISSUANCE' } },
    };
    try {
      const result = await this.api.post<{ disabled_count?: number }>(requests[action].url, requests[action].body);
      if (action === 'disable_keys') {
        this.teamCredentials.clearAll();
        this.systemControlStatus.set(Number(result.disabled_count || 0) + ' API keys disabled and new key issuance paused.');
      } else if (action === 'enable_issuance') {
        this.systemControlStatus.set('New key issuance enabled. Previously disabled keys remain inactive.');
      } else {
        this.systemControlStatus.set(action === 'pause' ? 'Gateway paused.' : 'Gateway resumed.');
      }
      this.toast.success(this.systemControlStatus());
      await this.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.systemControlStatus.set(message);
      this.toast.error(message);
    }
  }

  gatewayStateLabel(): string {
    const status = this.systemStatus();
    if (!status) return 'Loading status…';
    return status.enabled ? 'GATEWAY ENABLED' : status.environment_allows ? 'GATEWAY PAUSED' : 'FORCED OFF BY ENV';
  }

  gatewayToggleText(): string { return this.systemStatus()?.enabled ? 'Pause gateway' : 'Resume gateway'; }

  gatewayToggleDisabled(): boolean {
    const status = this.systemStatus();
    return !status || (!status.environment_allows && !status.enabled);
  }

  activeKeyCountText(): string {
    const status = this.systemStatus();
    if (!status) return '— active API keys';
    return Number(status.active_api_keys).toLocaleString() + ' active API keys' +
      (status.key_issuance_enabled ? ' · key issuance enabled' : ' · key issuance paused');
  }

  gatewayHelp(): string {
    return this.systemStatus()?.enabled
      ? 'Pausing blocks new completions. In-flight requests may finish.'
      : 'New completions are blocked. Existing keys remain stored unless separately disabled.';
  }

  private async loadMetrics(): Promise<void> {
    try { this.metrics.set(await this.api.get<MetricsResponse>(this.timeRangeUrl('/api/metrics'))); }
    catch (error) { this.error.set(error instanceof Error ? error.message : String(error)); }
  }

  private async loadSystemStatus(): Promise<void> {
    try {
      const status = await this.api.get<SystemStatus>('/api/system/status');
      this.systemStatus.set(status);
      this.auth.setPublicAppAccess(Boolean(status.public_app_access));
    } catch (error) {
      this.systemControlStatus.set('System controls could not be refreshed: ' + (error instanceof Error ? error.message : String(error)));
    }
  }

  private restoreProviderHealth(): void {
    try {
      const saved = JSON.parse(localStorage.getItem('tomato-provider-health') || 'null') as { providers?: ProviderHealth[]; checked_at?: number } | null;
      if (!saved || !Array.isArray(saved.providers) || !saved.checked_at || Date.now() - saved.checked_at > 86400000) return;
      this.providerHealth.set(saved.providers);
      this.providerHealthCheckedAt.set(saved.checked_at);
    } catch { /* Ignore malformed or unavailable cached health. */ }
  }

  private setRange(start: Date, end: Date, label: string, preset: Preset | ''): void {
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
      this.error.set('Choose a valid range with a start time before its end time.');
      return;
    }
    this.range.set({ start, end, label, preset });
    void this.refresh();
  }

  private timeRangeUrl(path: string): string {
    const params = new URLSearchParams({ start_time: this.range().start.toISOString(), end_time: this.range().end.toISOString() });
    return path + (path.includes('?') ? '&' : '?') + params.toString();
  }

  private toLocalInput(date: Date): string {
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  private defaultRange(): TimeRange {
    const end = new Date();
    return { start: new Date(end.getTime() - 86400000), end, label: 'Last 24 hours', preset: '24h' };
  }

  private makePath(values: number[]): string {
    if (!values.length || values.every(value => value === 0)) return '';
    const width = 640, height = 190, left = 38, right = 12, top = 14, bottom = 28;
    const maximum = Math.max(...values, 1);
    return values.map((value, index) => {
      const x = left + (width - left - right) * (values.length === 1 ? 0.5 : index / (values.length - 1));
      const y = top + (height - top - bottom) * (1 - value / maximum);
      return (index ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }).join(' ');
  }
}
