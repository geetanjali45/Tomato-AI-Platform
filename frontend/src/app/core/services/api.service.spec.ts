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

  afterEach(() => { http.verify(); vi.unstubAllGlobals(); });

  it('sends the admin bearer token and same-origin credentials on ordinary API requests', async () => {
    auth.adminToken.set('admin-token');
    const result = api.get<{ ok: boolean }>('/api/metrics');
    const request = http.expectOne('/api/metrics');
    expect(request.request.headers.get('Authorization')).toBe('Bearer admin-token');
    expect(request.request.withCredentials).toBe(true);
    request.flush({ ok: true });
    await expect(result).resolves.toEqual({ ok: true });
  });


  it('uses an explicitly supplied team key even when an admin session exists', async () => {
    auth.adminToken.set('admin-token');
    const result = api.getWithBearer<{ team_id: number }>('/api/teams/42/access', 'pasted-team-key');
    const request = http.expectOne('/api/teams/42/access');
    expect(request.request.headers.get('Authorization')).toBe('Bearer pasted-team-key');
    expect(request.request.withCredentials).toBe(true);
    request.flush({ team_id: 42 });
    await expect(result).resolves.toEqual({ team_id: 42 });
  });

  it('uses only the selected team key when team-scoped access is requested', async () => {
    credentials.set(42, 'older-team-key', 6);
    const selected = credentials.set(42, 'team-42-key', 7);
    credentials.setActiveCredential(selected);
    const result = api.teamGet<{ team_id: number }>('/api/teams/42/access', 42);
    const request = http.expectOne('/api/teams/42/access');
    expect(request.request.headers.get('Authorization')).toBe('Bearer team-42-key');
    expect(request.request.withCredentials).toBe(true);
    request.flush({ team_id: 42 });
    await expect(result).resolves.toEqual({ team_id: 42 });
  });


  it('streams SSE events with the selected team key and same-origin credentials', async () => {
    credentials.set(42, 'older-team-key', 6);
    const selected = credentials.set(42, 'team-42-key', 7);
    credentials.setActiveCredential(selected);
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      'data: {"type":"delta","content":"hello"}\n\ndata: {"type":"done"}\n\n',
      { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    const events: unknown[] = [];
    for await (const event of api.postEventStream('/api/refund-agent/stream', { message: 'hello' }, undefined, 42)) {
      events.push(event);
    }
    expect(events).toEqual([{ type: 'delta', content: 'hello' }, { type: 'done' }]);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.credentials).toBe('same-origin');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer team-42-key');
    expect((init.headers as Record<string, string>)['Accept']).toBe('text/event-stream');
  });


  it('parses CRLF-framed SSE and processes a final event without a trailing blank line', async () => {
    credentials.set(42, 'team-42-key', 7);
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      'data: {"type":"delta","content":"hello"}\r\n\r\ndata: {"type":"done"}',
      { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    const events: unknown[] = [];
    for await (const event of api.postEventStream('/api/refund-agent/stream', { message: 'hello' }, undefined, 42)) {
      events.push(event);
    }
    expect(events).toEqual([{ type: 'delta', content: 'hello' }, { type: 'done' }]);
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