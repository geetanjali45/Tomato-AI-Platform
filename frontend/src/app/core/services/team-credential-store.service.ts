import { Injectable } from '@angular/core';
@Injectable({ providedIn: 'root' })
export class TeamCredentialStore {
  private readonly keys = new Map<number, string>();
  set(teamId: number, key: string): void { if (Number.isFinite(teamId) && key.trim()) this.keys.set(teamId, key.trim()); }
  get(teamId: number): string | undefined { return this.keys.get(teamId); }
  remove(teamId: number): void { this.keys.delete(teamId); }
  clearAll(): void { this.keys.clear(); }
  has(teamId: number): boolean { return this.keys.has(teamId); }
  entries(): Array<{ teamId: number }> { return [...this.keys.keys()].map(teamId => ({ teamId })); }
}