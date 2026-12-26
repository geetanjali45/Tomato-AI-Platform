import { TestBed } from '@angular/core/testing';
import { TeamCredentialStore } from './team-credential-store.service';

describe('TeamCredentialStore', () => {
  it('keeps multiple team keys and selects an exact key for the refund assistant', () => {
    const store = TestBed.inject(TeamCredentialStore);
    const first = store.set(10, 'team-ten-first', 1, 'first key');
    const second = store.set(10, 'team-ten-second', 2, 'second key');
    store.set(20, 'team-twenty', 3, 'other team');
    expect(store.entries()).toHaveLength(3);
    expect(store.set(10, 'team-ten-second', 2, 'Second key renamed')).toBe(second);
    expect(store.entries()).toHaveLength(3);
    store.setActiveCredential(second);
    expect(store.preferredTeamId()).toBe(10);
    expect(store.get(10)).toBe('team-ten-second');
    expect(store.getKeyId(10)).toBe(2);
    store.remove(10, 1);
    expect(store.entries().map(item => item.id)).toContain(second);
    expect(store.get(10)).toBe('team-ten-second');
    const third = store.set(10, 'team-ten-third', 4, 'third key');
    store.setActiveCredential(second);
    store.removeRecord(second);
    expect(store.activeCredentialId()).toBe(third);
    expect(store.get(10)).toBe('team-ten-third');
    store.clearAll();
    expect(store.preferredTeamId()).toBeNull();
    expect(store.entries()).toEqual([]);
  });
});