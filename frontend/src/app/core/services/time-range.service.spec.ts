import { TimeRangeService } from './time-range.service';
describe('TimeRangeService', () => {
  it('starts with the 24-hour range', () => {
    const service = new TimeRangeService();
    expect(service.range().preset).toBe('24h');
    expect(service.range().end.getTime() - service.range().start.getTime()).toBe(86400000);
  });
  it('sets a preset using the configured duration', () => {
    const service = new TimeRangeService();
    service.setPreset('7d');
    expect(service.range().preset).toBe('7d');
    expect(service.range().end.getTime() - service.range().start.getTime()).toBe(604800000);
  });
  it('rejects an invalid custom range', () => {
    const service = new TimeRangeService();
    expect(() => service.setRange(new Date('2026-01-02'), new Date('2026-01-01'), 'Invalid', '')).toThrow();
  });
  it('adds UTC ISO query parameters without discarding existing parameters', () => {
    const service = new TimeRangeService();
    service.setRange(new Date('2026-01-01T00:00:00Z'), new Date('2026-01-02T00:00:00Z'), 'Test', '');
    const url = service.urlFor('/api/metrics?limit=10');
    expect(url).toContain('limit=10');
    expect(url).toContain('start_time=2026-01-01T00%3A00%3A00.000Z');
    expect(url).toContain('end_time=2026-01-02T00%3A00%3A00.000Z');
  });
});