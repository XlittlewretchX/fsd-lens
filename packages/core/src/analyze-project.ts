import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { createImportResolver, discoverSourceFiles, extractImports } from '@fsd/parser';
import {
  buildDependencyGraph,
  type DependencyGraph,
  type ProjectFile,
} from './build-dependency-graph.js';
import { checkArchitecture } from './check-architecture.js';
import { parseProjectConfig, type ProjectConfig } from './project-config.js';
import type { Diagnostic } from './rules/diagnostic.js';

export interface AnalyzeProjectOptions {
  config?: ProjectConfig;
  tsconfig?: string;
}

export interface AnalysisResult {
  graph: DependencyGraph;
  diagnostics: Diagnostic[];
}

/** Analyzes selected sources and their local dependencies without executing project code. */
export async function analyzeProject(
  projectDirectory: string,
  options: AnalyzeProjectOptions = {},
): Promise<AnalysisResult> {
  const paths = await discoverSourceFiles(projectDirectory);
  const projectRoot = await realpath(projectDirectory);
  const config = options.config ?? parseProjectConfig('{}');
  const sourceRoot = resolve(projectRoot, config.sourceDirectory);
  const fromProject = relative(projectRoot, sourceRoot);
  if (fromProject === '..' || fromProject.startsWith(`..${sep}`) || isAbsolute(fromProject)) {
    throw new TypeError('Source directory must stay inside the project');
  }
  if (!(await lstat(sourceRoot)).isDirectory() || (await realpath(sourceRoot)) !== sourceRoot) {
    throw new TypeError('Source directory must be a directory without symbolic links');
  }

  const sourcePrefix = fromProject.split(sep).join('/');
  const queue = paths.filter((path) => sourcePrefix === '' || path.startsWith(`${sourcePrefix}/`));
  const queued = new Set(queue);
  const resolveImport = await createImportResolver(projectRoot, options.tsconfig);
  const files: ProjectFile[] = [];
  const graphPath = (path: string) =>
    relative(sourceRoot, resolve(projectRoot, path)).split(sep).join('/');

  // Follow local imports outside sourceDirectory as well; cycles enqueue each file only once.
  for (let index = 0; index < queue.length; index++) {
    const path = queue[index];
    const source = await readFile(resolve(projectRoot, path), 'utf8');
    const imports = extractImports(path, source).map((reference) => {
      const resolution = resolveImport(path, reference.specifier);
      if (resolution.status !== 'resolved') return { ...reference, resolution };
      if (!queued.has(resolution.target)) {
        queued.add(resolution.target);
        queue.push(resolution.target);
      }
      return { ...reference, resolution: { ...resolution, target: graphPath(resolution.target) } };
    });
    files.push({ path: graphPath(path), imports });
  }

  const graph = buildDependencyGraph(files);
  return { graph, diagnostics: checkArchitecture(graph, config) };
}
