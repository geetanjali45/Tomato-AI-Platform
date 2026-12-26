import { Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ApiService } from '../core/services/api.service';
import { AuthService } from '../core/services/auth.service';
import { TeamCredentialStore } from '../core/services/team-credential-store.service';
import { TimeRangeService } from '../core/services/time-range.service';
import { ToastService } from '../core/services/toast.service';
import { DashboardApiService, DashboardMetrics } from '../core/dashboard-api.service';
import { OverviewComponent } from './overview/overview.component';
import { TracesComponent } from './traces/traces.component';
import { PromptsComponent } from './prompts/prompts.component';
import { SandboxComponent } from './sandbox/sandbox.component';
import { TeamsComponent } from './teams/teams.component';
import { ProvidersComponent } from './providers/providers.component';
import { McpComponent } from './mcp/mcp.component';
import { AuditComponent } from './audit/audit.component';

const apiStub = {
  get: vi.fn().mockResolvedValue([]),
  post: vi.fn().mockResolvedValue({}),
  put: vi.fn().mockResolvedValue({}),
  patch: vi.fn().mockResolvedValue({}),
  delete: vi.fn().mockResolvedValue({}),
  teamGet: vi.fn().mockResolvedValue({}),
  teamPost: vi.fn().mockResolvedValue({}),
  teamPatch: vi.fn().mockResolvedValue({}),
  teamDelete: vi.fn().mockResolvedValue({}),
  postEventStream: vi.fn(),
};
const dashboardStub = {
  metrics: vi.fn(() => of<DashboardMetrics>({ requests: 0, p50_ms: null, p95_ms: null, spend_inr: 0, error_rate: 0, cache_hit_rate: 0, trace_queue_drops: 0, series: [], spend_by_team_chart: [] })),
  providerHealth: vi.fn(() => of({ providers: [] })),
  systemStatus: vi.fn(() => Promise.resolve({})),
};
const toastStub = { success: vi.fn(), error: vi.fn(), info: vi.fn() };

async function renderPage(component: Type<unknown>, authOverride?: Partial<AuthService>): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [component],
    providers: [
      { provide: ApiService, useValue: apiStub },
      { provide: DashboardApiService, useValue: dashboardStub },
      { provide: ToastService, useValue: toastStub },
      ...(authOverride ? [{ provide: AuthService, useValue: authOverride }] : [AuthService]),
      TeamCredentialStore,
      TimeRangeService,
      provideRouter([]),
      provideNoopAnimations(),
    ],
  });
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Angular workspace page smoke tests', () => {
  it('renders the Overview workspace', async () => {
    const page = await renderPage(OverviewComponent);
    expect(page.querySelector('#rangePresetGroup')).not.toBeNull();
  });
  it('renders the Trace Explorer workspace', async () => {
    const page = await renderPage(TracesComponent);
    expect(page.textContent?.toLowerCase()).toContain('trace');
  });
  it('renders the Prompt Studio workspace', async () => {
    const page = await renderPage(PromptsComponent);
    expect(page.textContent?.toLowerCase()).toContain('prompt');
  });
  it('starts with a literal input placeholder in the editable prompt template', async () => {
    const page = await renderPage(PromptsComponent);
    const editor = page.querySelector<HTMLTextAreaElement>('#template');
    expect(editor?.value).toContain('{input}');
    expect(editor?.value).not.toContain('&#123;input&#125;');
  });
  it('renders the Refund Assistant workspace', async () => {
    const page = await renderPage(SandboxComponent);
    expect(page.querySelector('.agent-chat-heading h3')?.textContent).toContain('Refund assistant');
  });
  it('renders the Teams workspace', async () => {
    const page = await renderPage(TeamsComponent);
    expect(page.querySelector('.team-directory h2')?.textContent).toContain('Team directory');
  });
  it('renders the Providers workspace', async () => {
    const page = await renderPage(ProvidersComponent);
    expect(page.querySelector('#checkProviderHealth')?.textContent).toContain('Check health');
  });
  it('renders the MCP workspace', async () => {
    const page = await renderPage(McpComponent);
    expect(page.querySelector('.mcp-tools h3')?.textContent).toContain('Platform conversation');
  });
  it('renders the Audit workspace', async () => {
    const page = await renderPage(AuditComponent);
    expect(page.querySelector('#refreshAudit')?.textContent).toContain('Refresh log');
  });
  it('renders the legacy request/error and spend line charts with their labels and empty-state behavior', async () => {
    dashboardStub.metrics.mockReturnValueOnce(of<DashboardMetrics>({
      requests: 30, p50_ms: 20, p95_ms: 40, spend_inr: 0.375,
      error_rate: 0.1, cache_hit_rate: 0.5, trace_queue_drops: 0,
      series: [
        { label: '2026-12-26T09:00:00Z', requests: 10, errors: 1, spend_inr: 0.125 },
        { label: '2026-12-26T10:00:00Z', requests: 20, errors: 2, spend_inr: 0.25 },
      ],
      spend_by_team_chart: [{ team_id: 7, team_name: 'Support', spend_inr: 0.375 }],
    }));
    const page = await renderPage(OverviewComponent, { canRead: signal(true), isAdminAuthenticated: signal(false) });
    expect(page.querySelectorAll('#requestInsight svg path')).toHaveLength(2);
    expect(page.querySelector('#requestInsight .chart-legend')?.textContent).toContain('Requests');
    expect(page.querySelector('#requestInsight .chart-legend')?.textContent).toContain('Errors');
    expect(page.querySelectorAll('#spendInsight svg path')).toHaveLength(1);
    expect(page.querySelectorAll('#spendInsight svg circle')).toHaveLength(2);
    expect(page.querySelector('#teamSpendInsight .team-spend-row')?.textContent).toContain('Support');
  });

});