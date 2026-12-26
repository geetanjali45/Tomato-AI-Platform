import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TeamCredentialStore } from '../../core/services/team-credential-store.service';
import { ToastService } from '../../core/services/toast.service';
import { TimeRangeService } from '../../core/services/time-range.service';
import { SandboxComponent } from './sandbox.component';

describe('Refund assistant team-key selection', () => {
  it('keeps selection separate until the user explicitly connects a key', () => {
    const teamGet = vi.fn().mockResolvedValue({ has_orders: false, order_count: 0 });
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
    TestBed.configureTestingModule({
      imports: [SandboxComponent],
      providers: [
        { provide: ApiService, useValue: { teamGet } },
        { provide: AuthService, useValue: { canRead: () => false } },
        TeamCredentialStore,
        { provide: ToastService, useValue: toast },
        TimeRangeService,
        provideRouter([]),
      ],
    });
    const store = TestBed.inject(TeamCredentialStore);
    const fixture = TestBed.createComponent(SandboxComponent);
    const first = store.set(10, 'first-key', 1, 'First key');
    const second = store.set(20, 'second-key', 2, 'Second key');
    fixture.componentInstance.connectedKeys.set([
      { id: first, teamId: 10, keyId: 1, label: 'First key', teamName: 'Alpha' },
      { id: second, teamId: 20, keyId: 2, label: 'Second key', teamName: 'Beta' },
    ]);

    fixture.componentInstance.selectCredential(second);
    expect(fixture.componentInstance.selectedCredentialId()).toBe(second);
    expect(fixture.componentInstance.activeCredentialId()).toBe('');
    expect(fixture.componentInstance.teamId()).toBe(0);

    fixture.componentInstance.connectSelectedCredential();
    expect(fixture.componentInstance.activeCredentialId()).toBe(second);
    expect(fixture.componentInstance.teamId()).toBe(20);
    expect(store.get(20)).toBe('second-key');
    expect(toast.success).toHaveBeenCalled();
    fixture.destroy();
  });
});