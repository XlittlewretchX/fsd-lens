import { classifyFsdPath, type FsdLocation } from './classify-fsd-path.js';

interface ImportSite {
  specifier: string;
  kind: 'import' | 'export' | 'dynamic';
  typeOnly: boolean;
  line: number;
  column: number;
}

export interface ProjectImport extends ImportSite {
  resolution:
    { status: 'resolved'; target: string } | { status: 'external' } | { status: 'unresolved' };
}

export interface ProjectFile {
  path: string;
  imports: readonly ProjectImport[];
}

export interface FileNode {
  id: string;
  location: FsdLocation | null;
  incoming: string[];
  outgoing: string[];
}

export interface FileDependency extends ImportSite {
  id: string;
  source: string;
  target: string;
}

export interface DependencyGraph {
  nodes: FileNode[];
  edges: FileDependency[];
  externalImports: (ImportSite & { source: string })[];
  unresolvedImports: (ImportSite & { source: string })[];
}

/** Builds a directed file graph from source-root-relative paths and resolved import records. */
export function buildDependencyGraph(files: readonly ProjectFile[]): DependencyGraph {
  const graph: DependencyGraph = {
    nodes: [],
    edges: [],
    externalImports: [],
    unresolvedImports: [],
  };
  const nodesByPath = new Map<string, FileNode>();

  for (const { path } of files) {
    if (nodesByPath.has(path)) throw new TypeError(`Duplicate file path: ${path}`);

    const node: FileNode = {
      id: path,
      location: classifyFsdPath(path),
      incoming: [],
      outgoing: [],
    };
    nodesByPath.set(path, node);
    graph.nodes.push(node);
  }

  const edgeIds = new Set<string>();
  for (const file of files) {
    const source = nodesByPath.get(file.path)!;

    for (const { resolution, ...site } of file.imports) {
      const reference = { source: source.id, ...site };
      switch (resolution.status) {
        case 'external':
          graph.externalImports.push(reference);
          break;
        case 'unresolved':
          graph.unresolvedImports.push(reference);
          break;
        case 'resolved': {
          const target = nodesByPath.get(resolution.target);
          if (!target)
            throw new TypeError(`Import target is missing from the graph: ${resolution.target}`);

          const id = JSON.stringify([source.id, target.id, site.line, site.column]);
          if (edgeIds.has(id)) throw new TypeError(`Duplicate import edge: ${id}`);

          edgeIds.add(id);
          source.outgoing.push(id);
          target.incoming.push(id);
          graph.edges.push({ ...reference, id, target: target.id });
          break;
        }
      }
    }
  }

  return graph;
}
