import { sep } from 'node:path';
import type { EditorId } from '@fsd/core/contracts';

/** Fixed editor schemes only. Each path segment is escaped before adding the position. */
export function createEditorLink(
  filename: string,
  line: number,
  column: number,
  editor: EditorId,
): string {
  if (editor === 'webstorm' || editor === 'idea') {
    const query = new URLSearchParams({
      file: filename,
      line: String(line),
      column: String(column),
    });
    return `${editor}://open?${query}`;
  }
  const path = filename
    .split(sep)
    .map((part, index) =>
      sep === '\\' && index === 0 && /^[a-z]:$/iu.test(part) ? part : encodeURIComponent(part),
    )
    .join('/');
  return `${editor}://file${path.startsWith('/') ? '' : '/'}${path}:${line}:${column}`;
}
