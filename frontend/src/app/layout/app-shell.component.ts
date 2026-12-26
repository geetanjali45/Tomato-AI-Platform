import { AfterViewInit, Component, ElementRef, HostListener, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { filter } from 'rxjs';
import { ApiService } from '../core/services/api.service';
import { AuthService } from '../core/services/auth.service';
import { TeamCredentialStore } from '../core/services/team-credential-store.service';
import { ThemeService } from '../core/services/theme.service';
import { ToastService } from '../core/services/toast.service';
import { UnsavedChangesService } from '../core/services/unsaved-changes.service';

interface NavItem { label: string; route: string; icon: string; }
interface NavGroup { label: string; items: NavItem[]; }
interface RouteMeta { title: string; description: string; }
interface CommandItem { label:string; detail:string; icon:string; route?:string; action?:'exportDiagnostics'; }

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive, RouterOutlet, MatButtonModule, MatIconModule, MatListModule, MatSnackBarModule, MatToolbarModule, MatTooltipModule],
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.scss',
})
export class AppShellComponent implements AfterViewInit {
  @ViewChild('adminLoginDialog') adminLoginDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('commandDialog') commandDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('usageDialog') usageDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('commandSearch') commandSearch?: ElementRef<HTMLInputElement>;

  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly unsavedChanges = inject(UnsavedChangesService);
  private readonly teamCredentials = inject(TeamCredentialStore);
  private readonly router = inject(Router);

  readonly collapsed = signal(false);
  readonly mobileNavOpen = signal(false);
  private readonly mediaQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-width: 900px)') : null;
  readonly isHandset = signal(this.mediaQuery?.matches ?? false);
  readonly routeMeta = signal<RouteMeta>({ title: 'Overview', description: 'Gateway health, spend, and traffic at a glance.' });
  readonly themeIcon = computed(() => this.theme.currentTheme() === 'dark' ? 'light_mode' : 'dark_mode');
  readonly densityIcon = computed(() => this.theme.density() === 'compact' ? 'density_medium' : 'density_small');

  adminTokenInput = '';
  adminLoginError = '';
  adminLoginLoading = false;
  adminLoginDismissible = false;
  commandQuery = '';
  commandIndex = 0;

  readonly navGroups: NavGroup[] = [
    { label: 'OVERVIEW', items: [{ label: 'Overview', route: '/', icon: 'dashboard' }] },
    { label: 'OBSERVABILITY', items: [{ label: 'Traces', route: '/traces', icon: 'timeline' }] },
    { label: 'BUILD & TEST', items: [{ label: 'Prompts & evals', route: '/prompts', icon: 'code' }] },
    { label: 'WORKFLOWS', items: [{ label: 'Refund sandbox', route: '/sandbox', icon: 'science' }] },
    { label: 'CONTROL PLANE', items: [
      { label: 'Teams & budgets', route: '/teams', icon: 'groups' },
      { label: 'Providers & routing', route: '/providers', icon: 'hub' },
    ] },
    { label: 'INTEGRATIONS', items: [
      { label: 'Audit log', route: '/audit', icon: 'receipt_long' },
      { label: 'MCP tools', route: '/mcp', icon: 'extension' },
    ] },
  ];

  readonly routeCopy: Record<string, RouteMeta> = {
    '/': { title: 'Overview', description: 'Gateway health, spend, and traffic at a glance.' },
    '/traces': { title: 'Trace explorer', description: 'Explore provider, route, usage, cost, latency, fallback, cache, and error metadata. Request content is not stored.' },
    '/prompts': { title: 'Prompts & evaluations', description: 'Build prompts, manage immutable versions, compare changes, and evaluate them with configured providers.' },
    '/sandbox': { title: 'Refund assistant', description: 'Test the refund-resolution workflow with team-scoped order lookup and a live execution trail.' },
    '/teams': { title: 'Teams & budgets', description: 'Manage team access, routing policies, rate limits, budgets, and aggregate usage.' },
    '/providers': { title: 'Providers & routing', description: 'Review configured model routes, provider health, and shadow comparison activity.' },
    '/mcp': { title: 'MCP platform tools', description: 'Ask questions about live spend, cache, provider, request, and error data using platform tools.' },
    '/audit': { title: 'Audit log', description: 'Review team, key, prompt, evaluation, MCP, and platform activity. Secrets and request content are never shown.' },
  };

  readonly guideRoutes = [
    { title: 'Overview', route: '/', description: 'Traffic, latency, spend, cache, and errors for a chosen time window.' },
    { title: 'Traces', route: '/traces', description: 'Filter and inspect provider, route, token, latency, cost, and fallback metadata.' },
    { title: 'Prompts & evals', route: '/prompts', description: 'Version prompts, promote a version, and compare model evaluations.' },
    { title: 'Refund sandbox', route: '/sandbox', description: 'Create or connect a team, import its real order export as JSON, then chat with the refund agent. Order lookups are private to that team and the execution inspector shows the actual provider and upstream model.' },
    { title: 'Teams & budgets', route: '/teams', description: 'Manage team policies, keys, rate limits, and budget usage.' },
    { title: 'Providers & routing', route: '/providers', description: 'Review live model IDs, provider health, routing fallback, and shadow comparisons. The model picker discovers up to 40 account-available models; OpenRouter free models are filtered by zero listed input/output price.' },
    { title: 'Activity & audit log', route: '/audit', description: 'Search team, key, prompt, evaluation, and MCP events. Details are structured and sensitive values are excluded.' },
    { title: 'MCP assistant', route: '/mcp', description: 'Ask about spend, cache activity, provider usage, errors, or platform traffic. “Unknown” provider activity means a request was rejected before a provider was selected, not that a provider failed.' },
  ];

  readonly dynamicCommands = signal<CommandItem[]>([]);
  readonly filteredCommands = computed<CommandItem[]>(() => {
    const query = this.commandQuery.trim().toLowerCase();
    const navigation = this.navGroups.flatMap(group => group.items.map(item => ({
      label:item.label,detail:this.routeCopy[item.route]?.description||'',icon:item.icon,route:item.route,
    })));
    const all = [...navigation, ...this.dynamicCommands()];
    return query ? all.filter(item => (item.label + ' ' + item.detail).toLowerCase().includes(query)) : all;
  });

  constructor() {
    this.auth.initialize();
    try { this.collapsed.set(localStorage.getItem('tomato-sidebar-collapsed-v2') === 'true'); } catch { /* Use expanded navigation. */ }
    this.applyCollapsedState();
    this.mediaQuery?.addEventListener('change', event => this.isHandset.set(event.matches));
    this.router.events.pipe(filter(event => event instanceof NavigationEnd)).subscribe(() => {
      this.syncRouteMeta();
      this.closeNavigation();
    });
    this.syncRouteMeta();
  }

  ngAfterViewInit(): void {
    if (!this.auth.publicAppAccess()) queueMicrotask(() => this.openAdminLogin(false));
  }

  toggleSidebar(): void {
    if (this.isHandset()) this.mobileNavOpen.update(open => !open);
    else {
      this.collapsed.update(value => !value);
      this.applyCollapsedState();
    }
  }

  closeNavigation(): void { this.mobileNavOpen.set(false); }
  toggleTheme(): void { this.theme.toggleTheme(); }
  toggleDensity(): void { this.theme.toggleDensity(); }

  openAdminLogin(allowDismiss: boolean): void {
    this.adminLoginDismissible = allowDismiss;
    this.adminTokenInput = '';
    this.adminLoginError = '';
    this.adminLoginDialog?.nativeElement.showModal();
  }

  closeAdminLogin(): void {
    if (this.adminLoginDismissible) this.adminLoginDialog?.nativeElement.close();
  }

  async submitAdminLogin(): Promise<void> {
    if (!this.adminTokenInput.trim() || this.adminLoginLoading) return;
    this.adminLoginLoading = true;
    this.adminLoginError = '';
    try {
      await this.auth.signIn(this.adminTokenInput);
      this.adminLoginDialog?.nativeElement.close();
      this.toast.success('Admin session authenticated.');
    } catch (error) {
      this.adminLoginError = error instanceof Error ? error.message : String(error);
    } finally {
      this.adminLoginLoading = false;
    }
  }

  onAdminAccess(): void {
    if (this.auth.isAdminAuthenticated()) {
      if (this.unsavedChanges.hasUnsavedChanges()) { this.toast.error('Save or discard pending changes before signing out.'); return; }
      this.auth.signOut();
      this.teamCredentials.clearAll();
      this.dynamicCommands.set([]);
      this.toast.info('Admin session ended.');
      if (!this.auth.publicAppAccess()) this.openAdminLogin(false);
    } else this.openAdminLogin(true);
  }

  openUsageGuide(): void {
    this.closeNavigation();
    this.usageDialog?.nativeElement.showModal();
  }

  navigateFromGuide(route: string): void {
    this.usageDialog?.nativeElement.close();
    void this.router.navigateByUrl(route);
  }

  openCommandPalette(): void {
    this.closeNavigation();
    this.commandQuery = '';
    this.commandIndex = 0;
    this.commandDialog?.nativeElement.showModal();
    if(this.auth.canRead())void this.loadCommandCatalog();else this.dynamicCommands.set([]);
    queueMicrotask(() => this.commandSearch?.nativeElement.focus());
  }

  closeCommandPalette(): void { this.commandDialog?.nativeElement.close(); }

  navigateFromCommand(item: CommandItem): void {
    this.closeCommandPalette();
    if(item.action==='exportDiagnostics'){void this.exportDiagnostics();return}
    if(item.route)void this.router.navigateByUrl(item.route);
  }

  private async loadCommandCatalog(): Promise<void> {
    const [teamsResult,providersResult,tracesResult]=await Promise.allSettled([
      this.api.get<Array<{id:number;name:string;routing:string}>>('/api/teams'),
      this.api.get<{providers?:string[]}>('/api/eval/providers'),
      this.api.get<Array<{id:string|number;provider?:string;route?:string}>|{traces?:Array<{id:string|number;provider?:string;route?:string}>}>('/api/traces?limit=500'),
    ]);
    const items:CommandItem[]=[{label:'Evaluation datasets',detail:'Create or edit evaluation datasets',icon:'dataset',route:'/prompts'}];
    if(teamsResult.status==='fulfilled')for(const team of teamsResult.value||[])items.push({label:'Manage keys and quotas · '+team.name,detail:'Team #'+team.id+' · '+team.routing,icon:'key',route:'/teams?manage='+team.id});
    if(providersResult.status==='fulfilled')for(const provider of providersResult.value.providers||[])items.push({label:'Provider · '+provider,detail:'Configured route',icon:'hub',route:'/providers'});
    if(tracesResult.status==='fulfilled'){const response=tracesResult.value;const traces=Array.isArray(response)?response:(response.traces||[]);for(const trace of traces.slice(0,40))items.push({label:'Trace · '+trace.id,detail:(trace.provider||'unknown provider')+' · '+(trace.route||'auto'),icon:'timeline',route:'/traces?trace='+encodeURIComponent(String(trace.id))});}
    if(this.auth.publicAppAccess()||this.auth.isAdminAuthenticated())items.push({label:'Export sanitized diagnostics',detail:'Download a safe operational report',icon:'download',action:'exportDiagnostics'});
    this.dynamicCommands.set(items);
  }

  onCommandInput(value: string): void {
    this.commandQuery = value;
    this.commandIndex = 0;
  }

  onCommandKeydown(event: KeyboardEvent): void {
    const count = this.filteredCommands().length;
    if (event.key === 'ArrowDown' && count) {
      event.preventDefault();
      this.commandIndex = (this.commandIndex + 1) % count;
    } else if (event.key === 'ArrowUp' && count) {
      event.preventDefault();
      this.commandIndex = (this.commandIndex - 1 + count) % count;
    } else if (event.key === 'Enter' && count) {
      event.preventDefault();
      this.navigateFromCommand(this.filteredCommands()[this.commandIndex]);
    } else if (event.key === 'Escape') {
      this.closeCommandPalette();
    }
  }

  async exportDiagnostics(): Promise<void> {
    try {
      const data = await this.api.get<unknown>('/api/diagnostics/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'tomato-ai-diagnostics-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      this.toast.success('Sanitized diagnostics report exported.');
    } catch (error) {
      this.toast.error('Diagnostics export failed: ' + (error instanceof Error ? error.message : String(error)));
    }
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.mobileNavOpen()) {
      event.preventDefault();
      this.closeNavigation();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.openCommandPalette();
    }
  }

  private applyCollapsedState(): void {
    if (typeof document !== 'undefined') document.body.classList.toggle('sidebar-collapsed', this.collapsed());
    try { localStorage.setItem('tomato-sidebar-collapsed-v2', String(this.collapsed())); } catch { /* Storage may be disabled. */ }
  }

  private syncRouteMeta(): void {
    const path = this.router.url.split('?')[0].replace(/\/+$/, '') || '/';
    const meta = this.routeCopy[path] || this.routeCopy['/'];
    this.routeMeta.set(meta);
    document.title = meta.title + ' · Tomato AI';
  }
}
