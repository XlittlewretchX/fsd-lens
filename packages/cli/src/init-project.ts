import { lstat, readdir, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadProjectConfig, parseProjectConfig } from '@fsd/core';
import { initWorkflow } from './init-workflow.js';

export async function initProject(
  directory: string,
  options: { source?: string; ci?: boolean },
): Promise<string> {
  const { source, ci } = options;
  const root = await realpath(directory);
  const entries = await readdir(root, { withFileTypes: true });
  const filename = 'fsd-lens.config.json';
  const configPath = join(root, filename);
  const existing = entries.find((entry) => entry.name === filename);
  let sourceDirectory: string;
  if (existing) {
    if (!existing.isFile()) throw new TypeError(`${filename} должен быть обычным файлом`);
    const config = await loadProjectConfig(configPath);
    if (source !== undefined && source !== config.sourceDirectory) {
      throw new TypeError(`Измените sourceDirectory в существующем ${filename}`);
    }
    sourceDirectory = config.sourceDirectory;
  } else {
    const hasSrc = entries.some((entry) => entry.name === 'src' && entry.isDirectory());
    sourceDirectory = source ?? (hasSrc ? 'src' : '.');
    parseProjectConfig(JSON.stringify({ sourceDirectory }));
  }

  const sourcePath = join(root, sourceDirectory);
  if (!(await lstat(sourcePath)).isDirectory() || (await realpath(sourcePath)) !== sourcePath) {
    throw new TypeError('Каталог исходников должен быть директорией без символических ссылок');
  }
  const workflow = ci ? await initWorkflow(root, entries) : '';
  if (existing) return `${filename} уже существует, оставлен без изменений.\n${workflow}`;
  const json = JSON.stringify({ sourceDirectory }, null, 2) + '\n';
  await writeFile(configPath, json, { flag: 'wx' });
  return `Создан ${filename}.\n${workflow}`;
}
