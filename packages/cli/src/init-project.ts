import { lstat, readdir, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadProjectConfig, parseProjectConfig } from '@fsd/core';

export async function initProject(directory: string, source?: string): Promise<string> {
  const root = await realpath(directory);
  const entries = await readdir(root, { withFileTypes: true });
  const filename = 'fsd-lens.config.json';
  const configPath = join(root, filename);
  const existing = entries.find((entry) => entry.name === filename);
  if (existing) {
    if (!existing.isFile()) throw new TypeError(`${filename} должен быть обычным файлом`);
    const config = await loadProjectConfig(configPath);
    if (source !== undefined && source !== config.sourceDirectory) {
      throw new TypeError(`Измените sourceDirectory в существующем ${filename}`);
    }
    return `${filename} уже существует, оставлен без изменений.\n`;
  }

  const hasSrc = entries.some((entry) => entry.name === 'src' && entry.isDirectory());
  const sourceDirectory = source ?? (hasSrc ? 'src' : '.');
  const json = JSON.stringify({ sourceDirectory }, null, 2) + '\n';
  parseProjectConfig(json);
  const sourcePath = join(root, sourceDirectory);
  if (!(await lstat(sourcePath)).isDirectory() || (await realpath(sourcePath)) !== sourcePath) {
    throw new TypeError('Каталог исходников должен быть директорией без символических ссылок');
  }
  await writeFile(configPath, json, { flag: 'wx' });
  return `Создан ${filename}.\n`;
}
