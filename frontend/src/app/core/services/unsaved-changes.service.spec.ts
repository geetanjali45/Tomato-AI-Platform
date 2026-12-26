import { TestBed } from '@angular/core/testing';
import { UnsavedChangesService } from './unsaved-changes.service';

describe('UnsavedChangesService', () => {
  it('blocks global sign-out while any workspace has pending edits', () => {
    const service = TestBed.inject(UnsavedChangesService);
    expect(service.hasUnsavedChanges()).toBe(false);
    service.setDirty('team', true);
    expect(service.hasUnsavedChanges()).toBe(true);
    service.setDirty('prompts', true);
    service.setDirty('team', false);
    expect(service.hasUnsavedChanges()).toBe(true);
    service.setDirty('prompts', false);
    expect(service.hasUnsavedChanges()).toBe(false);
  });
});