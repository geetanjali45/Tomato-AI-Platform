import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ApiService } from '../core/services/api.service';
import { AuthService } from '../core/services/auth.service';
import { TeamCredentialStore } from '../core/services/team-credential-store.service';
import { TimeRangeService } from '../core/services/time-range.service';
import { ToastService } from '../core/services/toast.service';
import { DashboardApiService } from '../core/dashboard-api.service';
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
  metrics: vi.fn(() => of({ requests: 0, p50_ms: null, p95_ms: null, spend_inr: 0, error_rate: 0, cache_hit_rate: 0, trace_queue_drops: 0, series: [], spend_by_team_chart: [] })),
  providerHealth: vi.fn(() => of({ providers: [] })),
  systemStatus: vi.fn(() => Promise.resolve({})),
};
const toastStub = { success: vi.fn(), error: vi.fn(), info: vi.fn() };

async function renderPage(component: Type<unknown>): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [component],
    providers: [
      { provide: ApiService, useValue: apiStub },
      { provide: DashboardApiService, useValue: dashboardStub },
      { provide: ToastService, useValue: toastStub },
      AuthService,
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
    expect(page.querySelector('h1')?.textContent).toContain('Overview');
  });
  it('renders the Trace Explorer workspace', async () => {
    const page = await renderPage(TracesComponent);
    expect(page.querySelector('h1')?.textContent).toContain('Trace explorer');
  });
  it('renders the Prompt Studio workspace', async () => {
    const page = await renderPage(PromptsComponent);
    expect(page.querySelector('h1')?.textContent).toContain('Prompts');
  });
  it('renders the Refund Assistant workspace', async () => {
    const page = await renderPage(SandboxComponent);
    expect(page.querySelector('h1')?.textContent).toContain('Refund assistant');
  });
  it('renders the Teams workspace', async () => {
    const page = await renderPage(TeamsComponent);
    expect(page.querySelector('h1')?.textContent).toContain('Teams');
  });
  it('renders the Providers workspace', async () => {
    const page = await renderPage(ProvidersComponent);
    expect(page.querySelector('h1')?.textContent).toContain('Providers');
  });
  it('renders the MCP workspace', async () => {
    const page = await renderPage(McpComponent);
    expect(page.querySelector('h1')?.textContent).toContain('MCP');
  });
  it('renders the Audit workspace', async () => {
    const page = await renderPage(AuditComponent);
    expect(page.querySelector('h1')?.textContent).toContain('Activity');
  });
});