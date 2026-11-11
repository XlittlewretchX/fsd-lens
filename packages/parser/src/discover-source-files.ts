import { lstat, readdir } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';

const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.vue']);
const ignoredDirectories = new Set([
  'node_modules',
  'dist',
  'build',
  'coverage',
  'generated',
  '__generated__',
  '.git',
  '.hg',
  '.svn',
  '.cache',
  '.next',
  '.nuxt',
  '.output',
  '.svelte-kit',
  '.turbo',
  '.vite',
  '.data',
  '.pnpm-store',
]);

/** Lists source paths relative to rootDirectory without reading or executing their contents. */
export async function discoverSourceFiles(rootDirectory: string): Promise<string[]> {
  const root = resolve(rootDirectory);
  if (!(await lstat(root)).isDirectory()) {
    throw new TypeError('Source root must be a directory, not a file or symbolic link');
  }

  const directories = [''];
  const files: string[] = [];

  // An explicit stack keeps deeply nested projects independent of the JS call stack.
  while (directories.length > 0) {
    const directory = directories.pop()!;
    const entries = await readdir(join(root, directory), { withFileTypes: true });

    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const relativePath = join(directory, entry.name);

      if (entry.isDirectory()) {
        if (!ignoredDirectories.has(entry.name)) directories.push(relativePath);
      } else if (
        entry.isFile() &&
        sourceExtensions.has(extname(entry.name).toLowerCase()) &&
        !/\.(?:generated|gen)\.(?:[jt]sx?|vue)$/i.test(entry.name)
      ) {
        files.push(relativePath.split(sep).join('/'));
      }
    }
  }

  return files.sort();
}
