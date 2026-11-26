import { readFileSync, realpathSync, statSync } from 'node:fs';
import { lstat, realpath } from 'node:fs/promises';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import { discoverSourceFiles } from './discover-source-files.js';

export type ImportResolution =
  { status: 'resolved'; target: string } | { status: 'external' } | { status: 'unresolved' };

const extensions = ['.ts', '.tsx', '.d.ts', '.js', '.jsx', '.vue'];
const relativeSpecifier = /^\.{1,2}(?:\/|$)/;
const barePackage = /^(?:@[\w.-]+\/)?[\w-][\w.-]*(?:\/.*)?$/;

function isInside(root: string, path: string) {
  const fromRoot = relative(root, path);
  return fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot);
}

async function readOptions(root: string, configFile?: string) {
  const path = resolve(root, configFile ?? 'tsconfig.json');
  if (!isInside(root, path)) throw new TypeError('TypeScript config must be inside the project');

  try {
    await lstat(path);
  } catch (error) {
    if (!configFile && error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return {};
    }
    throw error;
  }

  function localJson(file: string) {
    if (!file.endsWith('.json') || !isInside(root, file)) return undefined;
    try {
      const canonical = realpathSync(file);
      return isInside(root, canonical) && statSync(canonical).isFile() ? canonical : undefined;
    } catch {
      return undefined;
    }
  }

  const fail = (diagnostic: ts.Diagnostic): never => {
    throw new SyntaxError(
      `${diagnostic.file?.fileName ?? path}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`,
    );
  };

  const parsed = ts.getParsedCommandLineOfConfigFile(
    path,
    {},
    {
      getCurrentDirectory: () => root,
      useCaseSensitiveFileNames: true,
      readDirectory: () => [],
      fileExists: (file) => localJson(file) !== undefined,
      readFile: (file) => {
        const canonical = localJson(file);
        if (canonical === undefined) return undefined;
        const source = readFileSync(canonical, 'utf8');
        const { error } = ts.parseConfigFileTextToJson(canonical, source);
        if (error) fail(error);
        return source;
      },
      onUnRecoverableConfigFileDiagnostic: fail,
    },
  );

  // Source discovery is independent of tsconfig's include/exclude and input-file list.
  const diagnostic = parsed?.errors.find(({ code }) => code !== 18002 && code !== 18003);
  if (diagnostic) fail(diagnostic);

  for (const [pattern, targets] of Object.entries(parsed?.options.paths ?? {})) {
    if (
      pattern.split('*').length > 2 ||
      !Array.isArray(targets) ||
      targets.length === 0 ||
      targets.some((target) => typeof target !== 'string' || target.split('*').length > 2)
    ) {
      throw new SyntaxError(`${path}: invalid compilerOptions.paths entry "${pattern}"`);
    }
  }

  // TypeScript records where inherited paths were declared, but doesn't expose this field in its types.
  return (parsed?.options ?? {}) as ts.CompilerOptions & { pathsBasePath?: string };
}

function matchAlias(specifier: string, paths: Record<string, string[]>) {
  if (Object.hasOwn(paths, specifier)) return { targets: paths[specifier], wildcard: '' };

  let best: { targets: string[]; wildcard: string; prefixLength: number } | undefined;
  for (const [pattern, targets] of Object.entries(paths)) {
    const star = pattern.indexOf('*');
    if (star < 0 || (best && star <= best.prefixLength)) continue;
    const prefix = pattern.slice(0, star);
    const suffix = pattern.slice(star + 1);
    if (
      specifier.length >= prefix.length + suffix.length &&
      specifier.startsWith(prefix) &&
      specifier.endsWith(suffix)
    ) {
      best = {
        targets,
        wildcard: specifier.slice(prefix.length, specifier.length - suffix.length),
        prefixLength: prefix.length,
      };
    }
  }
  return best;
}

/** Builds a resolver against the files discovered under one project root. */
export async function createImportResolver(rootDirectory: string, configFile?: string) {
  const files = await discoverSourceFiles(rootDirectory);
  const root = await realpath(rootDirectory);
  const options = await readOptions(root, configFile);
  const aliasBase =
    options.baseUrl ??
    options.pathsBasePath ??
    dirname(resolve(root, configFile ?? 'tsconfig.json'));
  const paths = options.paths ?? {};
  const targets = new Map(files.map((file) => [resolve(root, file), file]));

  function findTarget(base: string, specifier: string) {
    const path = resolve(base, specifier);
    const directoryOnly = specifier.endsWith('/') || specifier === '.' || specifier === '..';
    if (!directoryOnly) {
      const extension = extname(path);
      if (extension === '.js' || extension === '.jsx') {
        const stem = path.slice(0, -extension.length);
        const substitutes =
          extension === '.jsx' ? ['.tsx', '.ts', '.d.ts'] : ['.ts', '.tsx', '.d.ts'];
        for (const suffix of substitutes) {
          const target = targets.get(stem + suffix);
          if (target !== undefined) return target;
        }
      }

      const exact = targets.get(path);
      if (exact !== undefined) return exact;
      for (const suffix of extensions) {
        const target = targets.get(path + suffix);
        if (target !== undefined) return target;
      }
    }

    for (const suffix of extensions) {
      const target = targets.get(resolve(path, `index${suffix}`));
      if (target !== undefined) return target;
    }
    return undefined;
  }

  function resolveImport(importer: string, specifier: string): ImportResolution {
    if (isAbsolute(importer) || targets.get(resolve(root, importer)) !== importer) {
      throw new TypeError('Importer must be a discovered project-relative source path');
    }

    if (relativeSpecifier.test(specifier)) {
      const target = findTarget(dirname(resolve(root, importer)), specifier);
      return target === undefined ? { status: 'unresolved' } : { status: 'resolved', target };
    }

    if (isAbsolute(specifier) || specifier === '') return { status: 'unresolved' };
    if (/^[a-z][a-z\d+.-]*:/i.test(specifier)) return { status: 'external' };

    const alias = matchAlias(specifier, paths);
    if (alias) {
      for (const candidate of alias.targets) {
        const target = findTarget(
          aliasBase,
          candidate.replace('*', () => alias.wildcard),
        );
        if (target !== undefined) return { status: 'resolved', target };
      }
    }

    if (options.baseUrl) {
      const target = findTarget(options.baseUrl, specifier);
      if (target !== undefined) return { status: 'resolved', target };
    }

    return !alias && barePackage.test(specifier)
      ? { status: 'external' }
      : { status: 'unresolved' };
  }

  return resolveImport;
}
