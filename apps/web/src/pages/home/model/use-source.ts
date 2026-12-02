import { ref, shallowRef } from 'vue';
import type { EditorId, SourceSnippet } from '@fsd/core/contracts';
import { loadSource, loadEditorLink, SourceRequestError } from '../api/load-source';

export function useSource() {
  const snippet = shallowRef<SourceSnippet | null>(null);
  const loading = ref(false);
  const failure = ref<number | null>(null);
  const editorUrl = ref<string | null>(null);
  const linkLoading = ref(false);
  const linkFailed = ref(false);
  let sourceRequest: AbortController | undefined;
  let linkRequest: AbortController | undefined;

  async function load(diagnosticId: string) {
    sourceRequest?.abort();
    const request = new AbortController();
    sourceRequest = request;
    snippet.value = null;
    failure.value = null;
    loading.value = true;
    try {
      const result = await loadSource(diagnosticId, request.signal);
      if (!request.signal.aborted) snippet.value = result;
    } catch (error) {
      if (!request.signal.aborted)
        failure.value = error instanceof SourceRequestError ? error.status : 0;
    } finally {
      if (!request.signal.aborted) loading.value = false;
    }
  }

  async function prepareLink(diagnosticId: string, editor: EditorId) {
    linkRequest?.abort();
    const request = new AbortController();
    linkRequest = request;
    editorUrl.value = null;
    linkFailed.value = false;
    linkLoading.value = true;
    try {
      const url = await loadEditorLink(diagnosticId, editor, request.signal);
      if (!request.signal.aborted) editorUrl.value = url;
    } catch {
      if (!request.signal.aborted) linkFailed.value = true;
    } finally {
      if (!request.signal.aborted) linkLoading.value = false;
    }
  }

  function cancel() {
    sourceRequest?.abort();
    linkRequest?.abort();
  }
  return {
    snippet,
    loading,
    failure,
    editorUrl,
    linkLoading,
    linkFailed,
    load,
    prepareLink,
    cancel,
  };
}
