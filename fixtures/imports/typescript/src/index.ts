import { formatLabel, type Label } from './labels.js';
import type { LabelOptions } from './labels.js';

export type { Label } from './labels.js';
export { formatLabel } from './labels.js';

export function createLabel(label: Label, options: LabelOptions) {
  return formatLabel(label, options);
}

export const loadDefaultLabel = () => import('./defaults.js');
