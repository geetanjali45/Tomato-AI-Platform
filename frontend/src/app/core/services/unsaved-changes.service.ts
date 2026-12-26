import { Injectable, computed, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class UnsavedChangesService {
  private readonly entries = signal<Record<string, boolean>>({});
  readonly hasUnsavedChanges = computed(() => Object.values(this.entries()).some(Boolean));

  setDirty(scope: string, dirty: boolean): void {
    this.entries.update(current => current[scope] === dirty ? current : { ...current, [scope]: dirty });
  }
}