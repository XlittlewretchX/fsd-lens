import type { DependencyGraph } from './build-dependency-graph.js';
import type { FsdLayer } from './classify-fsd-path.js';

export type AggregationLevel = 'slice' | 'layer';

export interface AggregatedNode {
  id: string;
  layer: FsdLayer | null;
  slice: string | null;
  fileIds: string[];
  internalEdgeIds: string[];
}

export interface AggregatedDependency {
  id: string;
  source: string;
  target: string;
  fileEdgeIds: string[];
}

export interface AggregatedGraph {
  level: AggregationLevel;
  nodes: AggregatedNode[];
  edges: AggregatedDependency[];
}

/** Groups a file graph while retaining the IDs of the original files and imports. */
export function aggregateDependencyGraph(
  graph: DependencyGraph,
  level: AggregationLevel,
): AggregatedGraph {
  const groups = new Map<string, AggregatedNode>();
  const groupByFile = new Map<string, AggregatedNode>();

  for (const file of graph.nodes) {
    const layer = file.location?.layer ?? null;
    const slice = level === 'slice' ? (file.location?.slice ?? null) : null;
    const id = JSON.stringify([level, layer, slice]);
    let group = groups.get(id);
    if (!group) {
      group = { id, layer, slice, fileIds: [], internalEdgeIds: [] };
      groups.set(id, group);
    }
    group.fileIds.push(file.id);
    groupByFile.set(file.id, group);
  }

  const dependencies = new Map<string, AggregatedDependency>();
  for (const edge of graph.edges) {
    const source = groupByFile.get(edge.source);
    const target = groupByFile.get(edge.target);
    if (!source || !target) throw new TypeError(`Missing file node for dependency ${edge.id}`);

    if (source === target) {
      source.internalEdgeIds.push(edge.id);
      continue;
    }

    const id = JSON.stringify([source.id, target.id]);
    let dependency = dependencies.get(id);
    if (!dependency) {
      dependency = { id, source: source.id, target: target.id, fileEdgeIds: [] };
      dependencies.set(id, dependency);
    }
    dependency.fileEdgeIds.push(edge.id);
  }

  return { level, nodes: [...groups.values()], edges: [...dependencies.values()] };
}
