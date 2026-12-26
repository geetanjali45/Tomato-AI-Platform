import { CanDeactivateFn, Routes } from '@angular/router';
const promptCanDeactivate: CanDeactivateFn<import('./pages/prompts/prompts.component').PromptsComponent> = component => component.canDeactivate();
const teamCanDeactivate: CanDeactivateFn<import('./pages/teams/teams.component').TeamsComponent> = component => component.canDeactivate();

export const routes: Routes = [
{path:'',loadComponent:()=>import('./pages/overview/overview.component').then(m=>m.OverviewComponent),data:{title:'Overview'}},
{path:'traces',loadComponent:()=>import('./pages/traces/traces.component').then(m=>m.TracesComponent),data:{title:'Trace explorer'}},
{path:'prompts',loadComponent:()=>import('./pages/prompts/prompts.component').then(m=>m.PromptsComponent),canDeactivate:[promptCanDeactivate],data:{title:'Prompts & evaluations'}},
{path:'sandbox',loadComponent:()=>import('./pages/sandbox/sandbox.component').then(m=>m.SandboxComponent),data:{title:'Refund assistant'}},
{path:'teams',loadComponent:()=>import('./pages/teams/teams.component').then(m=>m.TeamsComponent),canDeactivate:[teamCanDeactivate],data:{title:'Teams & budgets'}},
{path:'providers',loadComponent:()=>import('./pages/providers/providers.component').then(m=>m.ProvidersComponent),data:{title:'Providers & routing'}},
{path:'mcp',loadComponent:()=>import('./pages/mcp/mcp.component').then(m=>m.McpComponent),data:{title:'MCP platform assistant'}},
{path:'audit',loadComponent:()=>import('./pages/audit/audit.component').then(m=>m.AuditComponent),data:{title:'Audit log'}},
{path:'**',redirectTo:''}
];