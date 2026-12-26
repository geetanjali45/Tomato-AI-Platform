import { TeamCredentialStore } from './team-credential-store.service';
describe('TeamCredentialStore', () => {
  it('isolates keys by team and keeps them in memory only', () => {
    const store = new TeamCredentialStore();
    store.set(1, 'team-one-key', 11);
    store.set(2, 'team-two-key', 22);
    expect(store.get(1)).toBe('team-one-key');
    expect(store.get(2)).toBe('team-two-key');
    expect(store.has(1)).toBeTrue();
  });
  it('does not remove a different key when a revoked key ID does not match', () => {
    const store = new TeamCredentialStore();
    store.set(1, 'team-key', 11);
    store.remove(1, 12);
    expect(store.get(1)).toBe('team-key');
    store.remove(1, 11);
    expect(store.has(1)).toBeFalse();
  });
  it('clears all team credentials on sign-out', () => {
    const store = new TeamCredentialStore();
    store.set(1, 'one');
    store.set(2, 'two');
    store.clearAll();
    expect(store.entries()).toEqual([]);
  });
});