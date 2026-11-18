import type { DependencyGraph, FileNode } from '../build-dependency-graph.js';
import { diagnosticForEdge, type Diagnostic } from './diagnostic.js';

function findComponents(graph: DependencyGraph): Map<string, number> {
  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const edgesById = new Map(graph.edges.map((edge) => [edge.id, edge]));
  const visited = new Set<string>();
  const finished: FileNode[] = [];

  // Traverse forward to record finishing order, then walk incoming edges in reverse order.
  // Explicit stacks let both passes handle long dependency chains without recursion.
  for (const start of graph.nodes) {
    if (visited.has(start.id)) continue;
    visited.add(start.id);
    const stack = [{ node: start, nextEdge: 0 }];

    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      if (frame.nextEdge === frame.node.outgoing.length) {
        finished.push(frame.node);
        stack.pop();
        continue;
      }

      const edge = edgesById.get(frame.node.outgoing[frame.nextEdge])!;
      frame.nextEdge += 1;
      if (visited.has(edge.target)) continue;
      visited.add(edge.target);
      stack.push({ node: nodesById.get(edge.target)!, nextEdge: 0 });
    }
  }

  const componentByFile = new Map<string, number>();
  let nextComponent = 0;

  for (const start of finished.reverse()) {
    if (componentByFile.has(start.id)) continue;
    const component = nextComponent++;
    componentByFile.set(start.id, component);
    const stack = [start];

    while (stack.length > 0) {
      const node = stack.pop()!;
      for (const edgeId of node.incoming) {
        const { source } = edgesById.get(edgeId)!;
        if (componentByFile.has(source)) continue;
        componentByFile.set(source, component);
        stack.push(nodesById.get(source)!);
      }
    }
  }

  return componentByFile;
}

/** Reports each file import that belongs to a cycle, including self-imports. */
export function checkDependencyCycles(graph: DependencyGraph): Diagnostic[] {
  const componentByFile = findComponents(graph);
  const diagnostics: Diagnostic[] = [];

  for (const edge of graph.edges) {
    // Within a component there is a path back from the target to the source.
    if (componentByFile.get(edge.source) !== componentByFile.get(edge.target)) continue;

    diagnostics.push(
      diagnosticForEdge(edge, {
        ruleId: 'cycles',
        severity: 'warning',
        title: 'Циклическая зависимость',
        description: 'Импорт входит в замкнутую цепочку зависимостей между файлами.',
        message:
          edge.source === edge.target
            ? `Импорт «${edge.specifier}» ссылается на тот же файл «${edge.source}».`
            : `Импорт «${edge.specifier}» ведёт в «${edge.target}», откуда цепочка импортов возвращается в «${edge.source}».`,
      }),
    );
  }

  return diagnostics;
}
