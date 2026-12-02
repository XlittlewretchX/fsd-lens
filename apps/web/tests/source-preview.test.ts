// @vitest-environment happy-dom
import { createApp, h, nextTick, ref, type App } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import type { SourceSnippet } from '@fsd/core/contracts';
import SourcePreview from '../src/pages/home/ui/SourcePreview.vue';
import { editorPreferenceKey } from '../src/pages/home/config/source-preview';

let app: App | undefined;
let container: HTMLDivElement;
const id = ref('first&/?');

function snippet(diagnosticId: string): SourceSnippet {
  return {
    diagnosticId,
    source: 'shared/api.ts',
    line: 4,
    column: 8,
    startLine: 2,
    endLine: 6,
    lines: [
      '// context',
      'export const count = 1;',
      `import "./${diagnosticId}.js";`,
      '',
      '// end',
    ],
  };
}
function mount() {
  container = document.createElement('div');
  document.body.append(container);
  app = createApp({ setup: () => () => h(SourcePreview, { diagnosticId: id.value }) });
  app.mount(container);
}
function fetchApi(
  source: (id: string, signal: AbortSignal) => Response | Promise<Response> = (id) =>
    Response.json(snippet(id)),
) {
  const fetcher = vi.fn((input: string, options: RequestInit) => {
    const url = new URL(input, 'http://localhost');
    const diagnosticId = url.searchParams.get('diagnosticId')!;
    if (url.pathname.endsWith('/source'))
      return Promise.resolve(source(diagnosticId, options.signal as AbortSignal));
    const editor = url.searchParams.get('editor');
    const link =
      editor === 'webstorm' || editor === 'idea'
        ? `${editor}://open?file=%2Fproject%2Fapi.ts&line=4&column=8`
        : `${editor}://file/project/api.ts:4:8`;
    return Promise.resolve(Response.json({ diagnosticId, editor, url: link }));
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
async function loaded() {
  await vi.waitFor(() => expect(container.querySelector('ol')).not.toBeNull());
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  container?.remove();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  id.value = 'first&/?';
});

it('shows context, line numbers and exactly one marked diagnostic line', async () => {
  const fetcher = fetchApi();
  mount();
  await loaded();
  const rows = [...container.querySelectorAll('li')];
  expect(rows).toHaveLength(5);
  expect([...container.querySelectorAll('.source__number')].map((row) => row.textContent)).toEqual([
    '2',
    '3',
    '4',
    '5',
    '6',
  ]);
  expect(container.querySelectorAll('[aria-current="location"]')).toHaveLength(1);
  expect(container.querySelector('[aria-current="location"] code')?.textContent).toBe(
    snippet(id.value).lines[2],
  );
  expect(container.textContent).toContain('столбец 8');
  expect(new URL(fetcher.mock.calls[0][0], 'http://local').searchParams.get('diagnosticId')).toBe(
    id.value,
  );
  expect(container.querySelector('a')?.getAttribute('href')).toBe(
    'vscode://file/project/api.ts:4:8',
  );
});

it.each([
  ['vscode-insiders', 'vscode-insiders://file/project/api.ts:4:8'],
  ['cursor', 'cursor://file/project/api.ts:4:8'],
  ['webstorm', 'webstorm://open?file=%2Fproject%2Fapi.ts&line=4&column=8'],
  ['idea', 'idea://open?file=%2Fproject%2Fapi.ts&line=4&column=8'],
])(
  'changes and persists the editor preference for %s and updates the link',
  async (editor, url) => {
    fetchApi();
    mount();
    await loaded();
    const select = container.querySelector('select')!;
    expect([...select.options].map((option) => option.textContent?.trim())).toEqual([
      'VS Code',
      'VS Code Insiders',
      'Cursor',
      'WebStorm',
      'IntelliJ IDEA',
    ]);
    select.value = editor;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(container.querySelector('a')?.getAttribute('href')).toBe(url));
    expect(JSON.parse(localStorage.getItem(editorPreferenceKey)!)).toBe(editor);
  },
);

it('restores a supported editor and ignores malformed saved preferences', async () => {
  localStorage.setItem(editorPreferenceKey, JSON.stringify('vscode-insiders'));
  fetchApi();
  mount();
  await loaded();
  expect(container.querySelector('select')?.value).toBe('vscode-insiders');
  app!.unmount();
  app = undefined;
  container.remove();
  localStorage.setItem(editorPreferenceKey, '{broken');
  mount();
  await loaded();
  expect(container.querySelector('select')?.value).toBe('vscode');
});

it('ignores a late response from a previously selected diagnostic', async () => {
  const pending = new Map<string, (response: Response) => void>();
  const signals = new Map<string, AbortSignal>();
  fetchApi((key, signal) => {
    signals.set(key, signal);
    return new Promise((resolve) => pending.set(key, resolve));
  });
  mount();
  const previous = id.value;
  id.value = 'second';
  await nextTick();
  expect(signals.get(previous)?.aborted).toBe(true);
  expect(container.querySelector('ol')).toBeNull();
  pending.get('second')!(Response.json(snippet('second')));
  await loaded();
  pending.get(previous)!(Response.json(snippet(previous)));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(container.querySelector('ol')?.textContent).toContain('./second.js');
  expect(container.querySelector('ol')?.textContent).not.toContain(`./${previous}.js`);
});

it.each([404, 409, 500])('shows a recoverable source failure for HTTP %s', async (status) => {
  let fail = true;
  fetchApi((key) => (fail ? new Response('', { status }) : Response.json(snippet(key))));
  mount();
  await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).not.toBeNull());
  expect(container.querySelector('a')).toBeNull();
  if (status === 409) expect(container.textContent).toContain('Повторите анализ');
  fail = false;
  container.querySelector('button')!.click();
  await loaded();
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

it('renders source text without interpreting HTML', async () => {
  fetchApi((key) =>
    Response.json({
      ...snippet(key),
      lines: ['<img src=x onerror="alert(1)">', '// two', '// three', '', '// end'],
    }),
  );
  mount();
  await loaded();
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('code')?.textContent).toContain('<img');
});

it('rejects malformed snippet responses', async () => {
  fetchApi(() => Response.json({ lines: [] }));
  mount();
  await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).not.toBeNull());
  expect(container.querySelector('ol')).toBeNull();
});

it('rejects a link with an unexpected protocol and allows retry', async () => {
  let fail = true;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      const url = new URL(input, 'http://localhost');
      const diagnosticId = url.searchParams.get('diagnosticId')!;
      if (url.pathname.endsWith('/source'))
        return Promise.resolve(Response.json(snippet(diagnosticId)));
      return Promise.resolve(
        Response.json({
          diagnosticId,
          editor: 'vscode',
          url: fail ? 'javascript:alert(1)' : 'vscode://file/project/api.ts:4:8',
        }),
      );
    }),
  );
  mount();
  await loaded();
  await vi.waitFor(() =>
    expect(container.querySelector('button')?.textContent).toContain('Повторить загрузку ссылки'),
  );
  expect(container.querySelector('a')).toBeNull();
  fail = false;
  container.querySelector('button')!.click();
  await vi.waitFor(() => expect(container.querySelector('a')).not.toBeNull());
});

it('aborts source and editor requests when the panel unmounts', () => {
  const signals: AbortSignal[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_input: string, options: RequestInit) => {
      signals.push(options.signal as AbortSignal);
      return new Promise<Response>(() => {});
    }),
  );
  mount();
  app!.unmount();
  app = undefined;
  expect(signals).toHaveLength(2);
  expect(signals.every((signal) => signal.aborted)).toBe(true);
});

it('keeps the newest editor link when responses arrive out of order', async () => {
  const pending = new Map<string, (response: Response) => void>();
  const signals = new Map<string, AbortSignal>();
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, options: RequestInit) => {
      const url = new URL(input, 'http://local');
      const diagnosticId = url.searchParams.get('diagnosticId')!;
      if (url.pathname.endsWith('/source'))
        return Promise.resolve(Response.json(snippet(diagnosticId)));
      const editor = url.searchParams.get('editor')!;
      signals.set(editor, options.signal as AbortSignal);
      return new Promise<Response>((resolve) => pending.set(editor, resolve));
    }),
  );
  mount();
  await loaded();
  const select = container.querySelector('select')!;
  select.value = 'vscode-insiders';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await nextTick();
  expect(signals.get('vscode')?.aborted).toBe(true);
  expect(container.querySelector('a')).toBeNull();
  pending.get('vscode-insiders')!(
    Response.json({
      diagnosticId: id.value,
      editor: 'vscode-insiders',
      url: 'vscode-insiders://file/project/api.ts:4:8',
    }),
  );
  await vi.waitFor(() => expect(container.querySelector('a')).not.toBeNull());
  pending.get('vscode')!(
    Response.json({
      diagnosticId: id.value,
      editor: 'vscode',
      url: 'vscode://file/project/api.ts:4:8',
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(container.querySelector('a')?.getAttribute('href')).toBe(
    'vscode-insiders://file/project/api.ts:4:8',
  );
});

it('keeps editor selection usable when browser storage is unavailable', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  fetchApi();
  mount();
  await loaded();
  const select = container.querySelector('select')!;
  expect(select.value).toBe('vscode');
  select.value = 'vscode-insiders';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(() =>
    expect(container.querySelector('a')?.getAttribute('href')).toBe(
      'vscode-insiders://file/project/api.ts:4:8',
    ),
  );
});
