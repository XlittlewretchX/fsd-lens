import { projectName } from '@/entities/project';
import { missing } from './missing';
import type { Options } from '@/entities/missing';

export { projectName, missing };
export type { Options };
export { unknown } from './missing';
export const loadMissing = () => import('./missing');
