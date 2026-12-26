import { Routes } from '@angular/router';
import { OverviewComponent } from './pages/overview/overview.component';
import { FeaturePageComponent } from './pages/feature-page/feature-page.component';

export const routes: Routes = [
  { path: '', component: OverviewComponent, data: { title: 'Overview' } },
  { path: 'traces', component: FeaturePageComponent, data: { title: 'Trace explorer', description: 'Explore provider, route, usage, cost, latency, fallback, cache, and error metadata. Request content is not stored.', status: 'NOT MIGRATED' } },
  { path: 'prompts', component: FeaturePageComponent, data: { title: 'Prompts & evaluations', description: 'Build prompts, manage immutable versions, compare changes, and evaluate them with configured providers.', status: 'NOT MIGRATED' } },
  { path: 'sandbox', component: FeaturePageComponent, data: { title: 'Refund assistant', description: 'Test the refund-resolution workflow with team-scoped order lookup and a live execution trail.', status: 'NOT MIGRATED' } },
  { path: 'teams', component: FeaturePageComponent, data: { title: 'Teams & budgets', description: 'Manage team access, routing policies, rate limits, budgets, and aggregate usage.', status: 'NOT MIGRATED' } },
  { path: 'providers', component: FeaturePageComponent, data: { title: 'Providers & routing', description: 'Review configured model routes, provider health, and shadow comparison activity.', status: 'NOT MIGRATED' } },
  { path: 'mcp', component: FeaturePageComponent, data: { title: 'MCP platform tools', description: 'Ask questions about live spend, cache, provider, request, and error data using platform tools.', status: 'NOT MIGRATED' } },
  { path: 'audit', component: FeaturePageComponent, data: { title: 'Audit log', description: 'Review team, key, prompt, evaluation, MCP, and platform activity. Secrets and request content are never shown.', status: 'NOT MIGRATED' } },
  { path: '**', redirectTo: '' },
];
