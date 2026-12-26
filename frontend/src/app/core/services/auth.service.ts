import { Injectable, computed, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly publicAccessConfigured = typeof document !== 'undefined' && document.body.dataset['publicAppAccess'] === 'true';
  readonly adminToken = signal('');
  readonly publicAppAccess = signal(this.publicAccessConfigured);
  readonly isAdminAuthenticated = computed(() => this.adminToken().length > 0);
  readonly canRead = computed(() => this.publicAppAccess() || this.isAdminAuthenticated());

  initialize(): void {
    this.publicAppAccess.set(this.publicAccessConfigured);
    this.applyBodyClasses();
  }

  async signIn(rawToken: string): Promise<void> {
    const token = rawToken.trim();
    if (!token) throw new Error('Enter the deployment admin token.');
    let response: Response;
    try {
      response = await fetch('/api/system/status', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Authorization: 'Bearer ' + token },
      });
    } catch {
      throw new Error('Could not reach the Tomato AI API. Check the connection and try again.');
    }
    const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok || payload['admin_authenticated'] !== true) {
      throw new Error(String(payload['detail'] || 'The admin token was not accepted.'));
    }
    this.adminToken.set(token);
    this.publicAppAccess.set(Boolean(payload['public_app_access']));
    this.applyBodyClasses();
  }

  signOut(): void {
    this.adminToken.set('');
    this.publicAppAccess.set(this.publicAccessConfigured);
    this.applyBodyClasses();
  }

  setPublicAppAccess(enabled: boolean): void {
    this.publicAppAccess.set(enabled);
    this.applyBodyClasses();
  }

  private applyBodyClasses(): void {
    if (typeof document === 'undefined') return;
    document.body.classList.toggle('public-demo', this.publicAppAccess());
    document.body.classList.toggle('admin-authenticated', this.isAdminAuthenticated());
    document.body.classList.toggle('access-pending', !this.canRead());
    document.body.dataset['publicAppAccess'] = String(this.publicAppAccess());
  }
}
