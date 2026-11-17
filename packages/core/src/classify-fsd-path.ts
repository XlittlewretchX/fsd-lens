export const layers = ['app', 'pages', 'widgets', 'features', 'entities', 'shared'] as const;

export type FsdLayer = (typeof layers)[number];

export interface FsdLocation {
  layer: FsdLayer;
  slice: string | null;
  segment: string | null;
}

/** Classifies a file path relative to the FSD source root. */
export function classifyFsdPath(filePath: string): FsdLocation | null {
  const parts = filePath.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) return null;

  // Only directories contribute to the FSD location.
  const [layerName, firstDirectory, secondDirectory] = parts.slice(0, -1);
  const layer = layers.find((candidate) => candidate === layerName);
  if (!layer) return null;

  if (layer === 'app' || layer === 'shared') {
    return { layer, slice: null, segment: firstDirectory ?? null };
  }

  return { layer, slice: firstDirectory ?? null, segment: secondDirectory ?? null };
}
