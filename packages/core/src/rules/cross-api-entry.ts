import type { FsdLayer, FsdLocation } from '../classify-fsd-path.js';

export interface CrossApiPolicy {
  allowedLayers?: readonly Exclude<FsdLayer, 'app' | 'shared'>[];
}

/** Checks the resolved entrypoint against the consumer's slice and configured layer policy. */
export function isCrossApiEntryPoint(
  source: FsdLocation | null | undefined,
  target: FsdLocation | null | undefined,
  targetPath: string,
  policy: CrossApiPolicy,
): boolean {
  if (
    !source?.slice ||
    !target?.slice ||
    source.layer !== target.layer ||
    source.slice === target.slice
  ) {
    return false;
  }

  const allowedLayers: readonly FsdLayer[] = policy.allowedLayers ?? ['entities'];
  if (!allowedLayers.includes(target.layer)) return false;

  const prefix = `${target.layer}/${target.slice}/@x/`;
  if (!targetPath.startsWith(prefix)) return false;

  const pathInApi = targetPath.slice(prefix.length);
  const entryName = pathInApi.replace(/\.(?:ts|tsx|js|jsx)$/, '');
  return (
    entryName !== pathInApi && (entryName === source.slice || entryName === `${source.slice}/index`)
  );
}
