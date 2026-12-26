import { TestBed } from '@angular/core/testing';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { AuditComponent } from './audit.component';

describe('Audit event details', () => {
  it('uses the legacy human-readable metadata labels and preserves values', async () => {
    TestBed.configureTestingModule({
      imports: [AuditComponent],
      providers: [
        { provide: ApiService, useValue: { get: vi.fn().mockResolvedValue({ events: [], total: 0 }) } },
        { provide: AuthService, useValue: { canRead: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(AuditComponent);
    const fields = fixture.componentInstance.metadata({
      created_at: '2026-12-26T00:00:00Z',
      actor: 'admin',
      action: 'team.updated',
      metadata: {
        team_id: 42,
        changed_fields: ['budget_inr', 'routing'],
        enabled: false,
        start_time: null,
      },
    });
    expect(fields).toEqual([
      ['Team', '42'],
      ['Changed settings', 'budget_inr, routing'],
      ['Enabled', 'No'],
      ['Window start', '—'],
    ]);
    fixture.destroy();
  });
});