import { routes } from './app.routes';
describe('Angular route coverage', () => {
  it('registers every existing Tomato AI workspace route', () => {
    const paths = routes.map(route => route.path);
    expect(paths).toEqual(['', 'traces', 'prompts', 'sandbox', 'teams', 'providers', 'mcp', 'audit', '**']);
  });
  it('lazy-loads every user-facing workspace', () => {
    for (const route of routes.filter(item => item.path !== '**')) {
      expect(typeof route.loadComponent).toBe('function', 'route ' + route.path + ' should lazy-load its page');
    }
  });
});