import { Injectable, signal } from '@angular/core';

export type TimePreset = '1h' | '24h' | '7d' | '30d';
export interface TimeRange {
  start: Date;
  end: Date;
  label: string;
  preset: TimePreset | '';
}

@Injectable({ providedIn: 'root' })
export class TimeRangeService {
  readonly presets: Array<{ value: TimePreset; label: string; duration: number; rangeLabel: string }> = [
    { value: '1h', label: '1h', duration: 3600000, rangeLabel: 'Last hour' },
    { value: '24h', label: '24h', duration: 86400000, rangeLabel: 'Last 24 hours' },
    { value: '7d', label: '7d', duration: 604800000, rangeLabel: 'Last 7 days' },
    { value: '30d', label: '30d', duration: 2592000000, rangeLabel: 'Last 30 days' },
  ];
  readonly range = signal<TimeRange>(this.defaultRange());

  setPreset(value: TimePreset): void {
    const preset = this.presets.find(item => item.value === value);
    if (!preset) return;
    const end = new Date();
    this.setRange(new Date(end.getTime() - preset.duration), end, preset.rangeLabel, value);
  }

  setRange(start: Date, end: Date, label: string, preset: TimePreset | ''): void {
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
      throw new Error('Choose a valid range with a start time before its end time.');
    }
    this.range.set({ start, end, label, preset });
  }

  urlFor(path: string): string {
    const params = new URLSearchParams({
      start_time: this.range().start.toISOString(),
      end_time: this.range().end.toISOString(),
    });
    return path + (path.includes('?') ? '&' : '?') + params.toString();
  }

  private defaultRange(): TimeRange {
    const end = new Date();
    return { start: new Date(end.getTime() - 86400000), end, label: 'Last 24 hours', preset: '24h' };
  }
}
