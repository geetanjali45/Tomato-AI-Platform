import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const output = resolve('dist/tomato-dashboard/browser/index.html');
const environment = (process.env.TOMATO_ENVIRONMENT || (process.env.RENDER?.toLowerCase() === 'true' ? 'production' : 'development')).trim().toLowerCase();
if (!['production', 'staging', 'development'].includes(environment)) {
  throw new Error('TOMATO_ENVIRONMENT must be production, staging, or development.');
}
const publicAccessValue = (process.env.TOMATO_PUBLIC_APP_ACCESS
  ?? process.env.TOMATO_PUBLIC_DEMO_READ_ONLY
  ?? 'false').trim().toLowerCase();
const publicAccess = ['1', 'true', 'yes'].includes(publicAccessValue);
const html = await readFile(output, 'utf8');
if (!html.includes('__TOMATO_ENVIRONMENT__') || !html.includes('__TOMATO_PUBLIC_APP_ACCESS__')) {
  throw new Error('Angular index.html is missing the Tomato AI runtime configuration placeholders.');
}
const safeEnvironment = environment.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
const rendered = html
  .replaceAll('__TOMATO_ENVIRONMENT__', safeEnvironment)
  .replaceAll('__TOMATO_PUBLIC_APP_ACCESS__', String(publicAccess));
if (rendered.includes('__TOMATO_ENVIRONMENT__') || rendered.includes('__TOMATO_PUBLIC_APP_ACCESS__')) {
  throw new Error('Tomato AI runtime configuration placeholders were not fully rendered.');
}
await writeFile(output, rendered, 'utf8');
process.stdout.write('Rendered Tomato AI runtime configuration into Angular index.html.\n');
