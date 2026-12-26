import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { TeamCredentialStore } from './team-credential-store.service';

describe('ApiService authentication boundaries', () => {
  let api: ApiService;
  let auth: AuthService;
  let credentials: TeamCredentialStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), ApiService, AuthService, TeamCredentialStore],
    });
    api = TestBed.inject(ApiService);
    auth = TestBed.inject(AuthService);
    credentials = TestBed.inject(TeamCredentialStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends the admin bearer token and same-origin credentials on ordinary API requests', async () => {
    auth.adminToken.set('admin-token');
    const result = api.get<{ ok: boolean }>('/api/metrics');
    const request = http.expectOne('/api/metrics');
    expect(request.request.headers.get('Authorization')).toBe('Bearer admin-token');
    expect(request.request.withCredentials).toBe(true);
    request.flush({ ok: true });
    await expect(result).resolves.toEqual({ ok: true });
  });

  it('uses only the selected team key when team-scoped access is requested', async () => {
    credentials.set(42, 'team-42-key', 7);
    const result = api.teamGet<{ team_id: number }>('/api/teams/42/access', 42);
    const request = http.expectOne('/api/teams/42/access');
    expect(request.request.headers.get('Authorization')).toBe('Bearer team-42-key');
    expect(request.request.withCredentials).toBe(true);
    request.flush({ team_id: 42 });
    await expect(result).resolves.toEqual({ team_id: 42 });
  });

  it('prefers admin authorization over a connected team key', async () => {
    auth.adminToken.set('admin-token');
    credentials.set(42, 'team-42-key', 7);
    const result = api.teamGet<{ team_id: number }>('/api/teams/42/keys', 42);
    const request = http.expectOne('/api/teams/42/keys');
    expect(request.request.headers.get('Authorization')).toBe('Bearer admin-token');
    request.flush({ team_id: 42 });
    await expect(result).resolves.toEqual({ team_id: 42 });
  });
});