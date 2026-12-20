import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { AnalysisResult } from '../../core/src/index.js';
import { runCli } from '../src/run-cli.js';

const fixture = (path: string) =>
  fileURLToPath(new URL(`../../../fixtures/${path}`, import.meta.url));
const temporaryDirectories: string[] = [];

async function project(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), 'fsd-cli-'));
  temporaryDirectories.push(root);
  for (const [path, source] of Object.entries(files)) {
    const filename = join(root, path);
    await mkdir(dirname(filename), { recursive: true });
    await writeFile(filename, source);
  }
  return root;
}

async function run(args: string[], cwd = process.cwd()) {
  let stdout = '';
  let stderr = '';
  const code = await runCli(args, {
    cwd,
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
  });
  return { code, stdout, stderr };
}

function report(stdout: string): AnalysisResult {
  return JSON.parse(stdout) as AnalysisResult;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe('init CLI', () => {
  const filename = 'fsd-lens.config.json';

  it('creates a minimal config that analyze uses without --source', async () => {
    const root = await project({
      'src/shared/api.ts': 'import "../features/cart";',
      'src/features/cart/index.ts': 'export {};',
      'other.ts': 'export {};',
    });
    expect((await run(['init'], root)).code).toBe(0);
    const result = await run(['analyze', '--format=json'], root);
    expect(result.code).toBe(1);
    expect(report(result.stdout).graph.nodes).toHaveLength(2);
    expect(report(result.stdout).diagnostics[0].ruleId).toBe('layer-direction');
  });

  it('uses the root without src and resolves explicit sources from the selected project', async () => {
    const root = await project({ 'client/ui/app/main.ts': 'export {};' });
    expect((await run(['init'], root)).code).toBe(0);
    expect(JSON.parse(await readFile(join(root, filename), 'utf8'))).toEqual({
      sourceDirectory: '.',
    });
    expect((await run(['init', 'client', '--source', 'ui'], root)).code).toBe(0);
    expect(JSON.parse(await readFile(join(root, 'client', filename), 'utf8'))).toEqual({
      sourceDirectory: 'ui',
    });
  });

  it('preserves custom rules and reports conflicting options', async () => {
    const json = '{"rules":{"cycles":"error"}}';
    const root = await project({ [filename]: json });
    expect((await run(['init'], root)).code).toBe(0);
    expect((await run(['init', '--source', 'src'], root)).code).toBe(2);
    expect(await readFile(join(root, filename), 'utf8')).toBe(json);
  });

  it('never follows a configuration symlink', async () => {
    const root = await project({ 'other.json': '{}' });
    await symlink(join(root, 'other.json'), join(root, filename));
    expect((await run(['init'], root)).code).toBe(2);
    expect(await readFile(join(root, 'other.json'), 'utf8')).toBe('{}');
  });

  const workflow = '.github/workflows/fsd-lens.yml';
  const npmProject = { 'package.json': '{}', 'package-lock.json': '{}' };

  it.each([
    ['npm', 'package-lock.json'],
    ['npm', 'npm-shrinkwrap.json'],
    ['pnpm', 'pnpm-lock.yaml'],
    ['yarn', 'yarn.lock'],
  ])('adds the %s workflow for %s to a configured project', async (manager, lock) => {
    const config = '{"sourceDirectory":"client","rules":{"cycles":"error"}}';
    const root = await project({
      'package.json': '{}',
      [lock]: '',
      [filename]: config,
      'client/app/index.ts': '',
      '.github/workflows/test.yml': 'custom',
    });
    const result = await run(['init', root, '--ci']);
    expect(result.code).toBe(0);
    expect(await readFile(join(root, workflow), 'utf8')).toBe(
      await readFile(new URL(`../templates/${manager}.yml`, import.meta.url), 'utf8'),
    );
    expect(await readFile(join(root, filename), 'utf8')).toBe(config);
    expect(await readFile(join(root, '.github/workflows/test.yml'), 'utf8')).toBe('custom');
  });

  it.each(['yml', 'yaml'])('preserves an existing .%s workflow on repeated runs', async (ext) => {
    const path = `.github/workflows/fsd-lens.${ext}`;
    const root = await project({ ...npmProject, [path]: 'custom' });
    expect((await run(['init', '--ci'], root)).code).toBe(0);
    expect((await run(['init', '--ci'], root)).code).toBe(0);
    expect(await readFile(join(root, path), 'utf8')).toBe('custom');
    if (ext === 'yaml')
      await expect(readFile(join(root, workflow))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it.each<Record<string, string>>([
    {},
    { 'package.json': '{}' },
    { ...npmProject, 'yarn.lock': '' },
    { ...npmProject, 'package.json': '{"packageManager":"pnpm@11.25.0"}' },
    { ...npmProject, 'package.json': '{broken' },
  ])('rejects missing or inconsistent package metadata before writing files: %j', async (files) => {
    const root = await project(files);
    expect((await run(['init', '--ci'], root)).code).toBe(2);
    for (const file of [filename, workflow]) {
      await expect(readFile(join(root, file))).rejects.toMatchObject({ code: 'ENOENT' });
    }
  });

  it('validates existing settings before adding the workflow', async () => {
    const root = await project({ ...npmProject, [filename]: '{"rules":{"cycles":"fatal"}}' });
    expect((await run(['init', '--ci'], root)).code).toBe(2);
    await expect(readFile(join(root, workflow))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it.each(['.github', '.github/workflows'])('refuses a symlink at %s', async (dir) => {
    const root = await project(npmProject);
    const outside = await project({});
    await mkdir(dirname(join(root, dir)), { recursive: true });
    await symlink(outside, join(root, dir));
    expect((await run(['init', '--ci'], root)).code).toBe(2);
    await expect(readFile(join(root, filename))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it.each([
    ['--source', '../outside'],
    ['--source', 'missing'],
    ['--source', 'file.ts'],
    ['--source', ''],
    ['--format', 'json'],
    ['--config', 'other.json'],
    ['--tsconfig', 'tsconfig.json'],
    ['--port', '0'],
  ])('does not write on invalid arguments %j', async (...args) => {
    const root = await project({ 'file.ts': '' });
    expect((await run(['init', ...args], root)).code).toBe(2);
    await expect(readFile(join(root, filename))).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('analyze CLI', () => {
  it('prints locations, rule identifiers and counts for architectural errors', async () => {
    const result = await run(['analyze', fixture('rules/layer-direction/src')]);
    expect(result.code).toBe(1);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('shared/api/catalog.ts:1:');
    expect(result.stdout).toContain('[error] layer-direction');
    expect(result.stdout).toContain('Файлов: 3, зависимостей: 2.');
    expect(result.stdout).toContain('Ошибок: 1, предупреждений: 0, сообщений: 0.');
  });

  it('emits only the full analysis result as JSON, including graph links', async () => {
    const result = await run(['analyze', fixture('rules/slice-isolation/src'), '--format=json']);
    expect(result.code).toBe(1);
    expect(result.stderr).toBe('');
    const analysis = report(result.stdout);
    expect(analysis.graph.nodes).toHaveLength(3);
    expect(analysis.diagnostics).toHaveLength(1);
    expect(analysis.graph.edges.some(({ id }) => id === analysis.diagnostics[0].edgeId)).toBe(true);
  });

  it('keeps warnings visible without failing the command', async () => {
    const result = await run(['analyze', fixture('rules/cycles/src'), '--format', 'json']);
    expect(result.code).toBe(0);
    expect(report(result.stdout).diagnostics.map(({ severity }) => severity)).toEqual([
      'warning',
      'warning',
    ]);
  });

  it('loads the default configuration from the chosen project', async () => {
    const result = await run(['analyze', fixture('rules/restricted-imports'), '--format=json']);
    expect(result.code).toBe(1);
    expect(report(result.stdout).diagnostics).toEqual([
      expect.objectContaining({
        ruleId: 'restricted-imports',
        source: 'features/payment/index.ts',
      }),
    ]);
  });

  it('uses the current directory and respects configured exceptions', async () => {
    const result = await run(['analyze', '--format=json'], fixture('rules/public-api'));
    expect(result.code).toBe(0);
    expect(report(result.stdout).diagnostics).toEqual([]);
  });

  it('resolves an explicit configuration from cwd and its sourceDirectory from the project', async () => {
    const root = await project({ 'policy.json': '{"rules":{"layer-direction":"off"}}' });
    const result = await run(
      ['analyze', fixture('rules/layer-direction/src'), '--config', 'policy.json', '--format=json'],
      root,
    );
    expect(result.code).toBe(0);
    expect(report(result.stdout).diagnostics).toEqual([]);
  });

  it('lets --source override sourceDirectory while retaining the project tsconfig', async () => {
    const root = await project({
      'tsconfig.json': '{"compilerOptions":{"baseUrl":".","paths":{"@/*":["src/*"]}}}',
      'fsd-lens.config.json': '{"sourceDirectory":"other","rules":{"layer-direction":"info"}}',
      'src/shared/api.ts': 'import "@/features/cart";',
      'src/features/cart/index.ts': 'export {};',
    });
    const result = await run(['analyze', root, '--source', 'src', '--format=json']);
    expect(result.code).toBe(0);
    expect(report(result.stdout).diagnostics).toEqual([
      expect.objectContaining({
        ruleId: 'layer-direction',
        severity: 'info',
        source: 'shared/api.ts',
      }),
    ]);
  });

  it('selects a tsconfig relative to the project, even when cwd differs', async () => {
    const root = await project({
      'tsconfig.json': '{broken',
      'config/aliases.json': '{"compilerOptions":{"paths":{"@/*":["../src/*"]}}}',
      'src/pages/home/index.ts': 'import "@/entities/project";',
      'src/entities/project/index.ts': 'export {};',
    });
    const result = await run([
      'analyze',
      root,
      '--source',
      'src',
      '--tsconfig',
      'config/aliases.json',
      '--format=json',
    ]);
    expect(result.code).toBe(0);
    expect(report(result.stdout).graph.edges).toHaveLength(1);
    expect(report(result.stdout).diagnostics).toEqual([]);
  });

  it('supports Vue SFCs and aliases through the real analyzer', async () => {
    const result = await run([
      'analyze',
      fixture('imports/vue'),
      '--source',
      'src',
      '--format=json',
    ]);
    expect(result.code).toBe(0);
    expect(report(result.stdout).graph.nodes).toHaveLength(3);
    expect(report(result.stdout).graph.edges).toHaveLength(4);
    expect(report(result.stdout).diagnostics).toEqual([]);
  });

  it('resolves a relative project path against cwd', async () => {
    const cwd = fixture('rules');
    const result = await run(['analyze', relative(cwd, fixture('rules/layer-direction/src'))], cwd);
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('[error] layer-direction');
  });

  it.each([[], ['--help'], ['analyze', '-h']])('shows help for %j', async (...args) => {
    const result = await run(args);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Использование: fsd-lens analyze');
    expect(result.stderr).toBe('');
  });

  it.each([
    ['unknown'],
    ['analyze', '--ci'],
    ['serve', '--ci'],
    ['analyze', '.', 'extra'],
    ['analyze', '--unknown'],
    ['analyze', '--format'],
    ['analyze', '--port', '3000'],
    ['serve', '--format', 'json'],
    ['serve', '--port'],
    ['serve', '--port', ''],
    ['serve', '--port', '-1'],
    ['serve', '--port', '65536'],
    ['serve', '--port', '1.5'],
    ['serve', '--port', '3e3'],
    ['serve', '--port', 'NaN'],
    ['analyze', '--format', 'xml'],
    ['analyze', '--config', ''],
    ['analyze', '--source', ''],
    ['analyze', '--tsconfig', ''],
    ['analyze', '--source', '../outside'],
  ])('rejects invalid arguments %j', async (...args) => {
    const result = await run(args);
    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/^fsd-lens: .+\n$/);
  });

  it.each([
    ['fsd-lens.config.json', '{broken'],
    ['fsd-lens.config.json', '{"rules":{"cycles":"fatal"}}'],
    ['tsconfig.json', '{broken'],
    ['Panel.vue', '<script setup>'],
  ])(
    'reports an analysis/configuration failure from %s on stderr only',
    async (filename, source) => {
      const root = await project({ [filename]: source });
      const result = await run(['analyze', root, '--format=json']);
      expect(result.code).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('fsd-lens:');
    },
  );

  it('does not ignore a missing explicitly selected config or project', async () => {
    const root = await project({});
    for (const args of [
      ['analyze', root, '--config', join(root, 'missing.json')],
      ['analyze', join(root, 'missing')],
    ]) {
      const result = await run(args);
      expect(result.code).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('ENOENT');
    }
  });

  it('escapes terminal control characters in diagnostics', async () => {
    const root = await project({ 'shared/api.ts': 'import "./missing\\u001b[2J";' });
    const result = await run(['analyze', root]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('\\u001b[2J');
    expect(result.stdout.replaceAll('\n', '')).not.toMatch(/\p{Cc}/u);
  });
});
