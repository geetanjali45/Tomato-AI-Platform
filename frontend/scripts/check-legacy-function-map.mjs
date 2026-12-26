import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const mainRef = 'origin/main';
const mainPath = 'tomato_ai/static/dashboard.js';
const mainSource = execFileSync('git', ['show', `${mainRef}:${mainPath}`], { encoding: 'utf8' });
const functionMap = readFileSync(new URL('../../MIGRATION_FUNCTION_MAP.md', import.meta.url), 'utf8');
const functionDeclarations = [...mainSource.matchAll(/\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g)].map(match => match[1]);
const namedArrowFunctions = [...mainSource.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g)].map(match => match[1]);
const mainFunctions = [...functionDeclarations, ...namedArrowFunctions];
const mappedFunctions = [...functionMap.matchAll(/^\|\s*`([^`]+)`\s*\|/gm)].map(match => match[1]);
const mainSet = new Set(mainFunctions);
const mappedSet = new Set(mappedFunctions);
const missing = [...mainSet].filter(name => !mappedSet.has(name)).sort();
const stale = [...mappedSet].filter(name => !mainSet.has(name)).sort();
const duplicates = [...new Set(mappedFunctions.filter((name, index) => mappedFunctions.indexOf(name) !== index))].sort();
const mainSha = execFileSync('git', ['rev-parse', mainRef], { encoding: 'utf8' }).trim();

if (missing.length || stale.length || duplicates.length) {
  process.stderr.write(`Legacy function map does not match ${mainRef} (${mainSha}).\n`);
  if (missing.length) process.stderr.write(`Missing Angular mappings: ${missing.join(', ')}\n`);
  if (stale.length) process.stderr.write(`Mappings no longer present on main: ${stale.join(', ')}\n`);
  if (duplicates.length) process.stderr.write(`Duplicate mappings: ${duplicates.join(', ')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Verified all ${mainFunctions.length} named dashboard function bindings on main (${mainSha}) have exactly one migration-map entry.\n`);
}
