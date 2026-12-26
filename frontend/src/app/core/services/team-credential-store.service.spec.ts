import { TestBed } from '@angular/core/testing';
import { TeamCredentialStore } from './team-credential-store.service';

describe('TeamCredentialStore', () => {
  it('keeps the selected refund-assistant team within the page session', () => {
    const store = TestBed.inject(TeamCredentialStore);
    store.set(10, 'team-ten');
    store.set(20, 'team-twenty');
    store.setPreferredTeam(20);
    expect(store.preferredTeamId()).toBe(20);
    store.remove(10);
    expect(store.preferredTeamId()).toBe(20);
    store.remove(20);
    expect(store.preferredTeamId()).toBeNull();
    store.set(30, 'team-thirty');
    store.setPreferredTeam(30);
    store.clearAll();
    expect(store.preferredTeamId()).toBeNull();
    expect(store.entries()).toEqual([]);
  });
});