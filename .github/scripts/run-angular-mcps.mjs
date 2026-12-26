import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const timeoutMs = 120_000;

function startMcp(args, cwd) {
  const child = spawn('npx', ['--yes', ...args], {
    cwd,
    env: { ...process.env, CI: '1' },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  let buffer = '';
  let nextId = 1;
  const pending = new Map();

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    while (true) {
      const newline = buffer.indexOf('\n');
      if (newline < 0) break;
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      let message;
      try { message = JSON.parse(line); } catch { continue; }
      if (message.id !== undefined && pending.has(message.id)) {
        const entry = pending.get(message.id);
        pending.delete(message.id);
        clearTimeout(entry.timer);
        if (message.error) entry.reject(new Error(message.error.message || JSON.stringify(message.error)));
        else entry.resolve(message.result);
      }
    }
  });

  child.on('error', error => {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(error);
    }
    pending.clear();
  });

  function request(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`MCP request timed out: ${method}`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  function notify(method, params = {}) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }

  return {
    child,
    request,
    notify,
    async initialize() {
      let result;
      try {
        result = await request('initialize', {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'tomato-ai-migration-runner', version: '1.0.0' },
        });
      } catch {
        result = await request('initialize', {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'tomato-ai-migration-runner', version: '1.0.0' },
        });
      }
      notify('notifications/initialized');
      return result;
    },
    async close() {
      for (const entry of pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(new Error('MCP server closed'));
      }
      pending.clear();
      child.kill('SIGTERM');
    },
  };
}

function textFrom(result) {
  return (result?.content || [])
    .filter(item => item.type === 'text' && typeof item.text === 'string')
    .map(item => item.text)
    .join('\n');
}

function extractBlockNames(result) {
  const candidates = [];
  const structured = result?.structuredContent ?? result;
  const visit = value => {
    if (typeof value === 'string') {
      if (/^[a-z0-9-]+\/[a-z0-9-]+$/i.test(value.trim())) candidates.push(value.trim());
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        if (typeof item === 'string' && /name|block|path|id/i.test(key)) visit(item);
        else if (typeof item === 'object') visit(item);
      }
    }
  };
  visit(structured);
  const text = textFrom(result);
  for (const match of text.matchAll(/[a-z0-9-]+\/[a-z0-9-]+/gi)) candidates.push(match[0]);
  return [...new Set(candidates)];
}

async function main() {
  const cwd = process.cwd();
  const material = startMcp(['@ngm-dev/cli@latest', 'mcp', '.'], cwd);
  try {
    const init = await material.initialize();
    const tools = await material.request('tools/list');
    const toolNames = (tools.tools || []).map(tool => tool.name);
    if (!toolNames.includes('get-all-block-names') || !toolNames.includes('generate-angular-material-block')) {
      throw new Error(`Material Blocks MCP tools unavailable: ${toolNames.join(', ')}`);
    }

    const catalogResult = await material.request('tools/call', {
      name: 'get-all-block-names',
      arguments: {},
    });
    const allNames = extractBlockNames(catalogResult);
    const wanted = ['page-shell-1', 'nav-with-page-header', 'simple-table', 'area-chart-1', 'bar-chart-1', 'donut-chart-1', 'line-chart-1'];
    const selected = allNames.filter(name =>
      wanted.some(slug => name === slug || name.endsWith('/' + slug))
    );
    if (!selected.some(name => name.endsWith('/page-shell-1'))) {
      throw new Error(`No free page-shell-1 block found in Material Blocks catalog. Catalog names: ${allNames.join(', ')}`);
    }

    const generated = await material.request('tools/call', {
      name: 'generate-angular-material-block',
      arguments: { blockNames: selected },
    });
    if (generated?.isError) throw new Error(textFrom(generated) || 'Material Blocks generation tool failed.');

    await writeFile('material-blocks-mcp-audit.json', JSON.stringify({
      server: init.serverInfo || null,
      tools: toolNames,
      selectedBlocks: selected,
      generation: generated,
    }, null, 2) + '\n');

    for (const blockName of selected) {
      const add = spawn('npx', ['--yes', '@ngm-dev/cli@latest', 'add', blockName, '--skip-asking-for-dependencies'], {
        cwd,
        env: { ...process.env, CI: '1' },
        stdio: 'inherit',
      });
      const code = await new Promise((resolve, reject) => {
        add.on('error', reject);
        add.on('close', resolve);
      });
      if (code !== 0) throw new Error(`Material Blocks CLI failed for ${blockName} (exit ${code}).`);
    }

    const stylesPath = 'src/app/ngm-dev-blocks/styles/ngm-dev-blocks-styles.scss';
    const stylesSource = await readFile(stylesPath, 'utf8');
    const forwardedStyles = [...stylesSource.matchAll(/@forward\s+['"]\.\/([^'"]+)['"]/g)]
      .map(match => match[1]);
    for (const styleName of forwardedStyles) {
      const segments = styleName.split('/');
      const fileName = segments.pop();
      const stylesRoot = 'src/app/ngm-dev-blocks/styles';
      const candidatePaths = [
        join(stylesRoot, ...segments, `_${fileName}.scss`),
        join(stylesRoot, ...segments, `${fileName}.scss`),
        join(stylesRoot, ...segments, fileName),
      ];
      if (candidatePaths.some(existsSync)) continue;
      const styleBlockName = segments.length
        ? `styles/${[...segments, fileName].join('/')}`
        : `styles/_${fileName}`;
      const addStyle = spawn('npx', ['--yes', '@ngm-dev/cli@latest', 'add', styleBlockName, '--skip-asking-for-dependencies'], {
        cwd,
        env: { ...process.env, CI: '1' },
        stdio: 'inherit',
      });
      const code = await new Promise((resolve, reject) => {
        addStyle.on('error', reject);
        addStyle.on('close', resolve);
      });
      if (code !== 0) throw new Error(`Material Blocks style setup failed for ${styleBlockName} (exit ${code}).`);
    }

    process.stdout.write(`Material Blocks MCP generated: ${selected.join(', ')}\n`);
  } finally {
    await material.close();
  }

  const angular = startMcp(['@angular/cli@latest', 'mcp'], cwd);
  try {
    await angular.initialize();
    const tools = await angular.request('tools/list');
    const toolNames = (tools.tools || []).map(tool => tool.name);
    const projectTool = ['get_project_info', 'getProjectInfo', 'list_projects', 'listProjects']
      .find(name => toolNames.includes(name));
    let projectAudit = null;
    if (projectTool) {
      projectAudit = await angular.request('tools/call', { name: projectTool, arguments: {} });
      if (projectAudit?.isError) throw new Error(textFrom(projectAudit) || 'Angular CLI MCP project inspection failed.');
    }
    await writeFile('angular-cli-mcp-audit.json', JSON.stringify({
      tools: toolNames,
      projectInspectionTool: projectTool,
      projectInspection: projectAudit,
    }, null, 2) + '\n');
    process.stdout.write(`Angular CLI MCP connected; tools: ${toolNames.join(', ')}\n`);
  } finally {
    await angular.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
