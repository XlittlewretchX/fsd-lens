import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { Diagnostic } from '@fsd/core';

import type { SourceSnippet } from '@fsd/core/contracts';
export type { SourceSnippet } from '@fsd/core/contracts';

const maxBytes = 1024 * 1024;

export async function resolveSourceFilename(
  projectRoot: string,
  sourceDirectory: string,
  diagnostic: Diagnostic,
): Promise<string> {
  const filename = resolve(projectRoot, sourceDirectory, diagnostic.source);
  const path = relative(projectRoot, filename);
  if (path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path)) {
    throw new Error('Source outside selected project');
  }
  if ((await realpath(filename)) !== filename) throw new Error('Symbolic links are not allowed');
  return filename;
}

/** Reads only a known diagnostic source, bounded to the selected physical project root. */
export async function readSourceSnippet(
  projectRoot: string,
  sourceDirectory: string,
  diagnostic: Diagnostic,
): Promise<SourceSnippet> {
  const filename = await resolveSourceFilename(projectRoot, sourceDirectory, diagnostic);
  const file = await open(
    filename,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > maxBytes || (await realpath(filename)) !== filename) {
      throw new Error('Source is unavailable or too large');
    }
    // Read at most 1 MiB + 1 byte, even if the file grows after stat().
    const buffer = Buffer.alloc(maxBytes + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, buffer.length - length, length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length > maxBytes) throw new Error('Source is too large');
    const current = await lstat(filename);
    if (
      current.dev !== stat.dev ||
      current.ino !== stat.ino ||
      (await realpath(filename)) !== filename
    ) {
      throw new Error('Source was replaced while reading');
    }
    const lines = buffer
      .subarray(0, length)
      .toString('utf8')
      .split(/\r\n|[\n\r\u2028\u2029]/u);
    if (diagnostic.line < 1 || diagnostic.line > lines.length) {
      throw new Error('Source location has changed');
    }
    const startLine = Math.max(1, diagnostic.line - 3);
    const endLine = Math.min(lines.length, diagnostic.line + 3);
    return {
      diagnosticId: diagnostic.id,
      source: diagnostic.source,
      line: diagnostic.line,
      column: diagnostic.column,
      startLine,
      endLine,
      lines: lines.slice(startLine - 1, endLine),
    };
  } finally {
    await file.close();
  }
}
