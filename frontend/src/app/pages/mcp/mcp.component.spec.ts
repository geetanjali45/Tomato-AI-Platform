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
});