import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { TeamCredentialStore } from './team-credential-store.service';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly teamCredentials = inject(TeamCredentialStore);

  get<T>(url: string): Promise<T> { return this.request<T>('GET', url); }
  getWithBearer<T>(url: string, token: string): Promise<T> { return this.request<T>('GET', url, undefined, undefined, token); }
  post<T>(url: string, body: unknown): Promise<T> { return this.request<T>('POST', url, body); }
  put<T>(url: string, body: unknown): Promise<T> { return this.request<T>('PUT', url, body); }
  patch<T>(url: string, body: unknown): Promise<T> { return this.request<T>('PATCH', url, body); }
  delete<T>(url: string): Promise<T> { return this.request<T>('DELETE', url); }
  teamGet<T>(url: string, teamId: number): Promise<T> { return this.request<T>('GET', url, undefined, teamId); }
  teamPost<T>(url: string, teamId: number, body: unknown): Promise<T> { return this.request<T>('POST', url, body, teamId); }
  teamPatch<T>(url: string, teamId: number, body: unknown): Promise<T> { return this.request<T>('PATCH', url, body, teamId); }
  teamDelete<T>(url: string, teamId: number): Promise<T> { return this.request<T>('DELETE', url, undefined, teamId); }

  async *postEventStream(url: string, body: unknown, signal?: AbortSignal, teamId?: number): AsyncGenerator<unknown, void, void> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
    const adminToken = this.auth.adminToken();
    const teamKey = teamId === undefined ? undefined : this.teamCredentials.get(teamId);
    if (teamId !== undefined) {
      if (!teamKey) throw new Error('No connected team key is available for this team.');
      headers['Authorization'] = 'Bearer ' + teamKey;
    } else if (adminToken) {
      headers['Authorization'] = 'Bearer ' + adminToken;
    }
    const response = await fetch(url, {
      method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(body), signal,
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
      throw new Error(String(payload?.['detail'] || payload?.['message'] || 'Stream request failed (' + response.status + ').'));
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error('The server did not return a readable event stream.');
    const decoder = new TextDecoder();
    let buffer = '';
    const decodeBlock = (block: string): { done: boolean; hasEvent: boolean; event?: unknown } => {
      const payload = block.split('\n').filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).trim()).join('\n');
      if (!payload) return { done: false, hasEvent: false };
      if (payload === '[DONE]') return { done: true, hasEvent: false };
      try { return { done: false, hasEvent: true, event: JSON.parse(payload) as unknown }; }
      catch { return { done: false, hasEvent: true, event: payload }; }
    };
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const parsed = decodeBlock(block);
        if (parsed.done) return;
        if (parsed.hasEvent) yield parsed.event;
        boundary = buffer.indexOf('\n\n');
      }
    }
    buffer += decoder.decode();
    buffer = buffer.replace(/\r\n/g, '\n');
    if (buffer.trim()) {
      const parsed = decodeBlock(buffer);
      if (parsed.done) return;
      if (parsed.hasEvent) yield parsed.event;
    }
  }

  async requestWithTimeout<T>(method: string, url: string, body?: unknown, timeoutMs = 10000): Promise<T> {
    const authHeaders = this.buildHeaders();
    const headers: Record<string, string> = {};
    authHeaders.keys().forEach(key => {
      const value = authHeaders.get(key);
      if (value !== null) headers[key] = value;
    });
    const response = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (!response.ok) {
      throw new Error(String(payload?.['detail'] || payload?.['message'] || 'Request failed (' + response.status + ').'));
    }
    return payload as T;
  }

  private async request<T>(method: string, url: string, body?: unknown, teamId?: number, authorizationOverride?: string): Promise<T> {
    try {
      const headers = authorizationOverride
        ? new HttpHeaders({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + authorizationOverride })
        : this.buildHeaders(teamId);
      return await firstValueFrom(this.http.request<T>(method, url, {
        body, headers, withCredentials: true,
      }));
    } catch (error) {
      if (error instanceof HttpErrorResponse) {
        const payload = error.error as Record<string, unknown> | null;
        throw new Error(String(payload?.['detail'] || payload?.['message'] || error.message || 'Request failed (' + error.status + ').'));
      }
      throw error instanceof Error ? error : new Error(String(error));
    }
  }

  private buildHeaders(teamId?: number): HttpHeaders {
    let headers = new HttpHeaders({ 'Content-Type': 'application/json' });
    const adminToken = this.auth.adminToken();
    const teamKey = teamId === undefined ? undefined : this.teamCredentials.get(teamId);
    if (adminToken) headers = headers.set('Authorization', 'Bearer ' + adminToken);
    else if (teamKey) headers = headers.set('Authorization', 'Bearer ' + teamKey);
    return headers;
  }
}
