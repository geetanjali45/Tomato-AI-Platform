import { Injectable, signal } from '@angular/core';

export type AppTheme = 'dark' | 'light';
export type AppDensity = 'comfortable' | 'compact';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly currentTheme = signal<AppTheme>(this.readInitialTheme());
  readonly density = signal<AppDensity>('comfortable');

  constructor() {
    this.applyTheme(this.currentTheme());
    this.applyDensity();
  }

  setTheme(theme: AppTheme): void {
    this.currentTheme.set(theme);
    this.applyTheme(theme);
    try { localStorage.setItem('tomato-theme', theme); } catch { /* Storage may be disabled. */ }
  }

  toggleTheme(): void { this.setTheme(this.currentTheme() === 'dark' ? 'light' : 'dark'); }

  toggleDensity(): void {
    this.density.set(this.density() === 'comfortable' ? 'compact' : 'comfortable');
    this.applyDensity();
  }

  private readInitialTheme(): AppTheme {
    try {
      const saved = localStorage.getItem('tomato-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch { /* Fall back to system preference. */ }
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }

  private applyTheme(theme: AppTheme): void {
    if (typeof document !== 'undefined') document.documentElement.dataset['theme'] = theme;
  }

  private applyDensity(): void {
    if (typeof document !== 'undefined') document.body.dataset['density'] = this.density();
  }
}
