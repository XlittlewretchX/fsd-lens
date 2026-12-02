import type { EditorId, EditorLink, SourceSnippet } from '@fsd/core/contracts';
import { editorLinkPrefixes } from '../config/source-preview';

export class SourceRequestError extends Error {
  constructor(public readonly status: number) {
    super(`HTTP ${status}`);
  }
}

async function request<T>(
  path: string,
  query: Record<string, string>,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(`/api/analysis/${path}?${new URLSearchParams(query)}`, {
    signal,
    cache: 'no-store',
  });
  if (!response.ok) throw new SourceRequestError(response.status);
  return response.json() as Promise<T>;
}

export async function loadSource(diagnosticId: string, signal: AbortSignal) {
  const snippet = await request<SourceSnippet>('source', { diagnosticId }, signal);
  if (
    !snippet ||
    snippet.diagnosticId !== diagnosticId ||
    typeof snippet.source !== 'string' ||
    !Number.isSafeInteger(snippet.startLine) ||
    !Number.isSafeInteger(snippet.endLine) ||
    !Number.isSafeInteger(snippet.line) ||
    !Number.isSafeInteger(snippet.column) ||
    snippet.startLine < 1 ||
    snippet.column < 1 ||
    snippet.line < snippet.startLine ||
    snippet.line > snippet.endLine ||
    !Array.isArray(snippet.lines) ||
    snippet.lines.length !== snippet.endLine - snippet.startLine + 1 ||
    snippet.lines.length > 7 ||
    !snippet.lines.every((line) => typeof line === 'string')
  ) {
    throw new Error('Invalid source snippet');
  }
  return snippet;
}

export async function loadEditorLink(diagnosticId: string, editor: EditorId, signal: AbortSignal) {
  const link = await request<EditorLink>('editor-link', { diagnosticId, editor }, signal);
  if (
    link.diagnosticId !== diagnosticId ||
    link.editor !== editor ||
    !link.url.startsWith(editorLinkPrefixes[editor])
  ) {
    throw new Error('Invalid editor link');
  }
  return link.url;
}
