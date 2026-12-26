import { TestBed } from '@angular/core/testing';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TeamCredentialStore } from '../../core/services/team-credential-store.service';
import { ToastService } from '../../core/services/toast.service';
import { TimeRangeService } from '../../core/services/time-range.service';
import { ActivatedRoute } from '@angular/router';
import { TeamsComponent } from './teams.component';

describe('Teams workspace budget and experiment presentation', () => {
  it('matches the legacy 80% warning and 95% danger budget thresholds', () => {
    TestBed.configureTestingModule({
      imports: [TeamsComponent],
      providers: [
        { provide: ApiService, useValue: { get: vi.fn().mockResolvedValue([]) } },
        { provide: AuthService, useValue: { canRead: () => false, isAdminAuthenticated: () => false } },
        TeamCredentialStore,
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
        TimeRangeService,
        { provide: ActivatedRoute, useValue: { queryParamMap: { subscribe: () => ({ unsubscribe() {} }) }, snapshot: { queryParamMap: { get: () => null } } } },
        { provide: ActivatedRoute, useValue: { queryParamMap: { subscribe: () => ({ unsubscribe() {} }) }, snapshot: { queryParamMap: { get: () => null } } } },
      ],
    });
    const fixture = TestBed.createComponent(TeamsComponent);
    const component = fixture.componentInstance;
    expect(component.budgetPercent(80, 100)).toBe(80);
    expect(component.budgetState(80, 100)).toBe('warning');
    expect(component.budgetState(94, 100)).toBe('warning');
    expect(component.budgetState(95, 100)).toBe('danger');
    expect(component.budgetPercent(120, 100)).toBe(100);
    expect(component.budgetPercent(100, 0)).toBe(0);
    fixture.destroy();
  });


  it('loads team API-key metadata with the selected team credential', async () => {
    const teamGet = vi.fn().mockResolvedValue([]);
    TestBed.configureTestingModule({
      imports: [TeamsComponent],
      providers: [
        { provide: ApiService, useValue: { get: vi.fn(), teamGet } },
        { provide: AuthService, useValue: { canRead: () => false, isAdminAuthenticated: () => false } },
        TeamCredentialStore,
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
        TimeRangeService,
        { provide: ActivatedRoute, useValue: { queryParamMap: { subscribe: () => ({ unsubscribe() {} }) }, snapshot: { queryParamMap: { get: () => null } } } },
      ],
    });
    const fixture = TestBed.createComponent(TeamsComponent);
    await fixture.componentInstance.loadKeys(42);
    expect(teamGet).toHaveBeenCalledWith('/api/teams/42/keys', 42);
    fixture.destroy();
  });

  it('maps A/B arm results into stable rows for the analytics table', () => {
    TestBed.configureTestingModule({
      imports: [TeamsComponent],
      providers: [
        { provide: ApiService, useValue: { get: vi.fn().mockResolvedValue([]) } },
        { provide: AuthService, useValue: { canRead: () => false, isAdminAuthenticated: () => false } },
        TeamCredentialStore,
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
        TimeRangeService,
        { provide: ActivatedRoute, useValue: { queryParamMap: { subscribe: () => ({ unsubscribe() {} }) }, snapshot: { queryParamMap: { get: () => null } } } },
      ],
    });
    const fixture = TestBed.createComponent(TeamsComponent);
    fixture.componentInstance.abMetrics.set({
      arms: { control: { requests: 12, error_rate: 0.1, spend_inr: 1.25, p50_ms: 20, p95_ms: 80 } },
    });
    expect(fixture.componentInstance.abArms()).toEqual([
      { name: 'control', requests: 12, error_rate: 0.1, spend_inr: 1.25, p50_ms: 20, p95_ms: 80 },
    ]);
    fixture.destroy();
  });
});