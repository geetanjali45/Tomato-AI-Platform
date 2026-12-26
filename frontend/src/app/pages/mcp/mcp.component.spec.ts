import { TestBed } from '@angular/core/testing';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TimeRangeService } from '../../core/services/time-range.service';
import { McpComponent } from './mcp.component';

describe('MCP structured result tables', () => {
  beforeEach(() => { TestBed.configureTestingModule({
    imports: [McpComponent],
    providers: [
      { provide: ApiService, useValue: { get: vi.fn(), post: vi.fn() } },
      AuthService,
      TimeRangeService,
    ],
  }); });

  it('renders provider usage as a structured table', () => {
    const fixture = TestBed.createComponent(McpComponent);
    fixture.componentInstance.buildTable('tomato_provider_usage', {
      providers: [{ provider: 'groq', stage: 'primary', requests: 12, errors: 2, spend_inr: 0.25 }],
    });
    fixture.detectChanges();
    const cells = Array.from(fixture.nativeElement.querySelectorAll('tbody tr:first-child td') as NodeListOf<HTMLTableCellElement>).map(cell => cell.textContent?.trim());
    expect(cells).toEqual(['groq', 'primary', '12', '2', '₹0.250000']);
  });

  it('shows recent failure records without inventing missing fields', () => {
    const fixture = TestBed.createComponent(McpComponent);
    fixture.componentInstance.buildTable('tomato_recent_failures', {
      recent: [{ category: 'timeout', stage: 'primary', provider: 'openai', latency_ms: 1200 }],
    });
    fixture.detectChanges();
    const cells = Array.from(fixture.nativeElement.querySelectorAll('tbody tr:first-child td') as NodeListOf<HTMLTableCellElement>).map(cell => cell.textContent?.trim());
    expect(cells).toEqual(['timeout', 'primary', 'openai', '1200 ms']);
  });
  it('preserves legacy relative time expressions including abbreviated units', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T10:00:00.000Z'));
    try {
      const fixture = TestBed.createComponent(McpComponent);
      const component = fixture.componentInstance;
      expect(component.chooseTool('provider usage last 2 hrs')).toBe('tomato_provider_usage');
      expect(component.range.range().label).toBe('Last 2 hours');
      expect(component.range.range().end.toISOString()).toBe('2026-12-26T10:00:00.000Z');
      expect(component.range.range().start.toISOString()).toBe('2026-12-26T08:00:00.000Z');
      expect(component.chooseTool('cache hit rate past 30 mins')).toBe('tomato_cache_activity');
      expect(component.range.range().label).toBe('Last 30 minutes');
      expect(component.range.range().start.toISOString()).toBe('2026-12-26T09:30:00.000Z');
    } finally {
      vi.useRealTimers();
    }
  });

  it('supports the legacy this-month and UTC day expressions', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T10:00:00.000Z'));
    try {
      const fixture = TestBed.createComponent(McpComponent);
      const component = fixture.componentInstance;
      component.chooseTool('overall activity this month');
      expect(component.range.range().label).toBe('This month (UTC)');
      expect(component.range.range().start.toISOString()).toBe('2026-12-01T00:00:00.000Z');
      expect(component.range.range().end.toISOString()).toBe('2026-12-26T10:00:00.000Z');
      component.chooseTool('requests today');
      expect(component.range.range().label).toBe('Today (UTC)');
      expect(component.range.range().start.toISOString()).toBe('2026-12-26T00:00:00.000Z');
      expect(component.range.range().end.toISOString()).toBe('2026-12-26T10:00:00.000Z');
    } finally {
      vi.useRealTimers();
    }
  });

});