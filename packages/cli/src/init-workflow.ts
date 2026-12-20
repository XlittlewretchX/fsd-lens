import type { Dirent } from 'node:fs';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const lockfiles = {
  npm: ['package-lock.json', 'npm-shrinkwrap.json'],
  pnpm: ['pnpm-lock.yaml'],
  yarn: ['yarn.lock'],
};

async function entry(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function detectManager(root: string, entries: Dirent[]) {
  const files = new Set(entries.filter((item) => item.isFile()).map((item) => item.name));
  if (!files.has('package.json')) {
    throw new TypeError('Запустите init --ci в корне проекта с package.json');
  }
  const matches = Object.entries(lockfiles)
    .filter(([, names]) => names.some((name) => files.has(name)))
    .map(([manager]) => manager);
  if (matches.length === 0) {
    throw new TypeError('Для CI установите зависимости и сохраните lock-файл npm, pnpm или Yarn');
  }
  if (matches.length > 1) {
    throw new TypeError(`Найдены lock-файлы нескольких менеджеров: ${matches.join(', ')}`);
  }
  const [manager] = matches;
  const manifest: unknown = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new TypeError('В package.json ожидается объект');
  }
  const packageManager = 'packageManager' in manifest ? manifest.packageManager : undefined;
  if (
    packageManager !== undefined &&
    (typeof packageManager !== 'string' || !packageManager.startsWith(`${manager}@`))
  ) {
    throw new TypeError(
      `Поле packageManager в package.json не соответствует lock-файлу ${manager}`,
    );
  }
  return manager;
}

export async function initWorkflow(root: string, entries: Dirent[]): Promise<string> {
  const github = join(root, '.github');
  const workflows = join(github, 'workflows');
  // Check each parent before descending so a project symlink cannot redirect writes.
  for (const dir of [github, workflows]) {
    const stat = await entry(dir);
    if (stat && !stat.isDirectory()) {
      throw new TypeError('.github и workflows должны быть каталогами без символических ссылок');
    }
  }
  const path = '.github/workflows/fsd-lens.yml';
  for (const file of [path, '.github/workflows/fsd-lens.yaml']) {
    const stat = await entry(join(root, file));
    if (stat && !stat.isFile()) throw new TypeError(`${file} должен быть обычным файлом`);
    if (stat) return `${file} уже существует, оставлен без изменений.\n`;
  }
  const manager = await detectManager(root, entries);
  const template = await readFile(new URL(`../templates/${manager}.yml`, import.meta.url));
  await mkdir(workflows, { recursive: true });
  await writeFile(join(root, path), template, { flag: 'wx' });
  return `Создан ${path} (${manager}).\n`;
}
