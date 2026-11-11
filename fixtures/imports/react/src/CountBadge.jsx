import { formatCount } from './format-count.js';

export function CountBadge({ count }) {
  return <span>{formatCount(count)}</span>;
}
