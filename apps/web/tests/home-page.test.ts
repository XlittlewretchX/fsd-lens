// @vitest-environment happy-dom
import { createApp, nextTick, type App } from 'vue';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { analyzeProject, parseProjectConfig } from '@fsd/core';
import type { AnalysisResult } from '@fsd/core/contracts';
import HomePage from '../src/pages/home/ui/HomePage.vue';

let report: AnalysisResult;
let cleanReport: AnalysisResult;
let unclassified: AnalysisResult;
let app: App | undefined;
let container: HTMLDivElement;

beforeAll(async () => {
  const fixture = (path: string) =>
    resolve(dirname(fileURLToPath(import.meta.url)), '../../../fixtures', path);
  const reports = await Promise.all(
    ['layer-direction', 'cycles', 'public-api'].map((name) =>
      analyzeProject(fixture(`rules/${name}/src`)),
    ),
  );
  report = {
    graph: {
      nodes: reports.flatMap(({ graph }) => graph.nodes),
      edges: reports.flatMap(({ graph }) => graph.edges),
      unresolvedImports: [],
      externalImports: [],
    },
    diagnostics: reports.flatMap(({ diagnostics }) => diagnostics),
  };
  cleanReport = await analyzeProject(fixture('imports/vue'), {
    config: parseProjectConfig('{"sourceDirectory":"src"}'),
  });
  unclassified = await analyzeProject(fixture('rules/unresolved-imports'));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  container?.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('diagnostic pane resizing', () => {
  function layout() {
    let width = 1000;
    let measure = () => {};
    const disconnect = vi.fn();
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains('report__panes') ? width : 0;
    });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          measure = callback;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    return {
      disconnect,
      resize(value: number) {
        width = value;
        measure();
      },
    };
  }
  const separator = () => container.querySelector<HTMLElement>('[role="separator"]')!;
  const width = () => Number(separator().getAttribute('aria-valuenow'));
  async function key(value: string) {
    separator().dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }));
    await nextTick();
  }

  it('resizes with the keyboard, respects both limits and resets on double click', async () => {
    layout();
    await show();
    expect(width()).toBe(380);
    expect(separator().getAttribute('aria-controls')).toBe(container.querySelector('aside')?.id);
    await key('ArrowLeft');
    expect(width()).toBe(404);
    await key('ArrowRight');
    expect(width()).toBe(380);
    await key('Home');
    await key('ArrowRight');
    expect(width()).toBe(300);
    await key('End');
    await key('ArrowLeft');
    expect(width()).toBe(672);
    separator().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await nextTick();
    expect(width()).toBe(380);
    expect(diagnostics()).toHaveLength(4);
  });

  it('captures pointer dragging, ignores other pointers and stops on cancellation', async () => {
    layout();
    await show();
    const handle = separator();
    const capture = vi.fn();
    const release = vi.fn();
    handle.setPointerCapture = capture;
    handle.releasePointerCapture = release;
    function pointer(type: string, x: number, pointerId = 1) {
      handle.dispatchEvent(
        new PointerEvent(type, {
          clientX: x,
          pointerId,
          isPrimary: true,
          button: 0,
          bubbles: true,
        }),
      );
    }
    pointer('pointerdown', 600);
    pointer('pointermove', 450, 2);
    await nextTick();
    expect(width()).toBe(380);
    pointer('pointermove', 450);
    await nextTick();
    expect(width()).toBe(530);
    expect(capture).toHaveBeenCalledWith(1);
    pointer('pointercancel', 450);
    pointer('pointermove', 700);
    await nextTick();
    expect(width()).toBe(530);
    expect(release).toHaveBeenCalledWith(1);
    expect(container.querySelector('.report__panes--resizing')).toBeNull();
  });

  it('keeps the list usable after window resizing and disconnects on unmount', async () => {
    const observer = layout();
    await show();
    await key('End');
    observer.resize(800);
    await nextTick();
    expect(width()).toBe(472);
    expect(separator().getAttribute('aria-valuemax')).toBe('472');
    observer.resize(1000);
    await nextTick();
    expect(width()).toBe(672);
    app!.unmount();
    app = undefined;
    expect(observer.disconnect).toHaveBeenCalledOnce();
  });
});

function mount() {
  container = document.createElement('div');
  document.body.append(container);
  app = createApp(HomePage);
  app.mount(container);
}

function stubReportFetch(fetcher: (input: string, options: RequestInit) => unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, options: RequestInit) =>
      input.includes('/source?') || input.includes('/editor-link?')
        ? Promise.resolve(new Response('', { status: 404 }))
        : fetcher(input, options),
    ),
  );
}

async function show(result = report) {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(result)));
  stubReportFetch(fetcher);
  mount();
  await vi.waitFor(() => expect(container.querySelector('dl')).not.toBeNull());
  return fetcher;
}

async function select(labelText: string, value: string) {
  const label = [...container.querySelectorAll('label')].find(
    (item) => item.firstChild?.textContent?.trim() === labelText,
  );
  const element = label?.querySelector('select');
  expect(element, `Select for ${labelText}`).toBeTruthy();
  element!.value = value;
  element!.dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(() => expect(element!.value).toBe(value));
}

const diagnostics = () => [...container.querySelectorAll('ul[aria-label="Диагностики"] > li')];

describe('architecture report page', () => {
  it('loads the real analysis shape and renders its counts, diagnostics and source positions', async () => {
    const fetcher = await show();
    expect(fetcher).toHaveBeenCalledWith('/api/analysis', {
      signal: expect.any(AbortSignal),
      cache: 'no-store',
    });
    expect(diagnostics()).toHaveLength(4);
    expect(container.textContent).toContain('Ошибок: 1');
    expect(container.textContent).toContain('Предупреждений: 3');
    expect(container.textContent).toContain('Показано 4 из 4');
    const first = report.diagnostics[0];
    expect(container.textContent).toContain(`${first.source}:${first.line}:${first.column}`);
    expect(container.textContent).toContain(first.message);
  });

  it('combines all three filters and resets them together', async () => {
    await show();
    await select('Правило', 'public-api');
    await select('Слой источника', 'pages');
    await select('Серьёзность', 'warning');
    await vi.waitFor(() => expect(diagnostics()).toHaveLength(1));
    expect(diagnostics()[0].textContent).toContain('public-api');
    await select('Серьёзность', 'error');
    await vi.waitFor(() =>
      expect(container.textContent).toContain('Нет диагностик по выбранным фильтрам'),
    );
    expect(container.textContent).toContain('Показано 0 из 4');
    container
      .querySelector('form button')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => expect(diagnostics()).toHaveLength(4));
    expect([...container.querySelectorAll('select')].every(({ value }) => value === '')).toBe(true);
  });

  it('filters by source layer rather than target layer', async () => {
    await show();
    await select('Слой источника', 'shared');
    await vi.waitFor(() => expect(diagnostics()).toHaveLength(1));
    expect(diagnostics()[0].textContent).toContain('layer-direction');
    await select('Слой источника', 'features');
    await vi.waitFor(() => expect(diagnostics()).toHaveLength(0));
  });

  it('keeps unclassified source diagnostics visible and filterable', async () => {
    await show(unclassified);
    await select('Слой источника', 'unclassified');
    await vi.waitFor(() => expect(diagnostics()).toHaveLength(4));
    expect(container.textContent).toContain('Вне FSD');
  });

  it('selects a diagnostic and shows its complete details', async () => {
    await show();
    const buttons = container.querySelectorAll<HTMLButtonElement>(
      'ul[aria-label="Диагностики"] button',
    );
    buttons[1].click();
    const selected = report.diagnostics[1];
    const inspector = container.querySelector('aside')!;
    await vi.waitFor(() => expect(buttons[1].getAttribute('aria-pressed')).toBe('true'));
    expect(buttons[0].getAttribute('aria-pressed')).toBe('false');
    expect(inspector.textContent).toContain(selected.message);
    expect(inspector.textContent).toContain(selected.description);
    expect(inspector.textContent).toContain(selected.source);
    expect(inspector.textContent).toContain(selected.target);
    expect(inspector.textContent).toContain(selected.specifier);
    expect(buttons[1].querySelector('code[title]')?.getAttribute('title')).toBe(
      `${selected.source}:${selected.line}:${selected.column}`,
    );
  });

  it('supports keyboard selection and removes hidden records from the inspector', async () => {
    await show();
    const buttons = container.querySelectorAll<HTMLButtonElement>(
      'ul[aria-label="Диагностики"] button',
    );
    buttons[0].focus();
    buttons[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await vi.waitFor(() => expect(buttons[1].getAttribute('aria-pressed')).toBe('true'));
    expect(document.activeElement).toBe(buttons[1]);
    await select('Слой источника', 'shared');
    await vi.waitFor(() =>
      expect(container.querySelector('aside')?.textContent).toContain(
        report.diagnostics[0].message,
      ),
    );
    await select('Серьёзность', 'warning');
    await vi.waitFor(() =>
      expect(container.querySelector('aside')?.textContent).toContain('Выберите диагностику'),
    );
    expect(container.querySelector('aside')?.textContent).not.toContain(
      report.diagnostics[1].message,
    );
  });

  it('distinguishes a clean report from empty filter results', async () => {
    await show(cleanReport);
    expect(container.textContent).toContain('Нарушений по включённым правилам не найдено');
    expect(container.querySelector('form')).toBeNull();
    expect(container.textContent).not.toContain('Не удалось');
  });

  it('shows loading and cancels its request on unmount', async () => {
    const fetcher = vi.fn().mockImplementation(() => new Promise<Response>(() => {}));
    stubReportFetch(fetcher);
    mount();
    await nextTick();
    expect(container.textContent).toContain('Загружаем отчёт');
    const signal = fetcher.mock.calls[0][1].signal as AbortSignal;
    app!.unmount();
    app = undefined;
    expect(signal.aborted).toBe(true);
  });

  it.each(['network', 'http', 'json'])('shows a recoverable %s failure', async (failure) => {
    const fetcher = vi.fn();
    if (failure === 'network') fetcher.mockRejectedValueOnce(new Error('offline'));
    if (failure === 'http') fetcher.mockResolvedValueOnce(new Response('', { status: 503 }));
    if (failure === 'json') fetcher.mockResolvedValueOnce(new Response('invalid json'));
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify(report)));
    stubReportFetch(fetcher);
    mount();
    await vi.waitFor(() =>
      expect(container.querySelector('.report__state[role="alert"]')).not.toBeNull(),
    );
    expect(container.textContent).not.toContain('Нарушений по включённым правилам не найдено');
    container.querySelector('button')!.click();
    await vi.waitFor(() => expect(diagnostics()).toHaveLength(4));
    expect(container.querySelector('.report__state[role="alert"]')).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe('report actions', () => {
  const rerunButton = () => container.querySelector<HTMLButtonElement>('.report__actions button')!;
  const downloadButton = () =>
    container.querySelector<HTMLButtonElement>('.report__actions button:last-child')!;

  it('posts one reanalysis, keeps the old report visible while pending and replaces it on success', async () => {
    const fetcher = await show();
    let finish!: (response: Response) => void;
    fetcher.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    rerunButton().click();
    rerunButton().click();
    await nextTick();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenLastCalledWith('/api/analysis', {
      method: 'POST',
      cache: 'no-store',
      signal: expect.any(AbortSignal),
    });
    expect(diagnostics()).toHaveLength(4);
    expect(rerunButton().disabled).toBe(true);
    expect(downloadButton().disabled).toBe(true);
    expect(rerunButton().textContent).toContain('Анализируем');
    finish(Response.json(cleanReport));
    await vi.waitFor(() => expect(container.textContent).toContain('Отчёт обновлён.'));
    expect(container.textContent).toContain('Нарушений по включённым правилам не найдено');
    expect(container.querySelector('dl')?.textContent).toContain(
      `Файлы${cleanReport.graph.nodes.length}`,
    );
    expect(rerunButton().disabled).toBe(false);
    expect(downloadButton().disabled).toBe(false);
  });

  it.each(['network', 'http', 'json'])(
    'preserves filters, selection and the successful report after a %s rerun failure',
    async (failure) => {
      const fetcher = await show();
      await select('Серьёзность', 'warning');
      await vi.waitFor(() => expect(diagnostics()).toHaveLength(3));
      const selectedButton = diagnostics()[1].querySelector('button')!;
      selectedButton.click();
      await nextTick();
      const oldDetails = container.querySelector('aside h3')?.textContent;
      if (failure === 'network') fetcher.mockRejectedValueOnce(new Error('offline'));
      if (failure === 'http') fetcher.mockResolvedValueOnce(new Response('', { status: 503 }));
      if (failure === 'json') fetcher.mockResolvedValueOnce(new Response('broken json'));
      rerunButton().click();
      await vi.waitFor(() =>
        expect(container.querySelector('.report__notice[role="alert"]')).not.toBeNull(),
      );
      expect(diagnostics()).toHaveLength(3);
      expect(container.querySelector('aside h3')?.textContent).toBe(oldDetails);
      expect(selectedButton.getAttribute('aria-pressed')).toBe('true');
      expect(container.querySelector<HTMLSelectElement>('#report-severity')?.value).toBe('warning');
      expect(downloadButton().disabled).toBe(false);
      fetcher.mockResolvedValueOnce(Response.json(cleanReport));
      rerunButton().click();
      await vi.waitFor(() => expect(container.textContent).toContain('Отчёт обновлён.'));
      expect(container.querySelector('.report__notice[role="alert"]')).toBeNull();
    },
  );

  it('reloads the code preview even when the diagnostic identifier remains unchanged', async () => {
    const fetcher = await show();
    const sourceCalls = () =>
      vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('/source?')).length;
    await vi.waitFor(() => expect(sourceCalls()).toBe(1));
    fetcher.mockResolvedValueOnce(Response.json(report));
    rerunButton().click();
    await vi.waitFor(() => expect(sourceCalls()).toBe(2));
    expect(container.querySelector('aside h3')?.textContent).toBe(report.diagnostics[0].title);
  });

  it('cancels the pending POST when the page unmounts', async () => {
    const fetcher = await show();
    fetcher.mockImplementationOnce(() => new Promise<Response>(() => {}));
    rerunButton().click();
    const signal = fetcher.mock.calls[1][1].signal as AbortSignal;
    app!.unmount();
    app = undefined;
    expect(signal.aborted).toBe(true);
  });

  it('downloads the complete latest successful report independently of filters and releases object URLs', async () => {
    const createUrl = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValueOnce('blob:first')
      .mockReturnValueOnce('blob:second');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const downloads: { href: string; filename: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push({ href: this.getAttribute('href')!, filename: this.download });
    });
    const fetcher = await show();
    await select('Серьёзность', 'error');
    await vi.waitFor(() => expect(diagnostics()).toHaveLength(1));
    downloadButton().click();
    downloadButton().click();
    expect(downloads).toEqual([
      { href: 'blob:first', filename: 'fsd-inspector-report.json' },
      { href: 'blob:first', filename: 'fsd-inspector-report.json' },
    ]);
    expect(createUrl).toHaveBeenCalledOnce();
    const firstBlob = createUrl.mock.calls[0][0] as Blob;
    expect(firstBlob.type).toBe('application/json;charset=utf-8');
    expect(JSON.parse(await firstBlob.text())).toEqual(report);
    fetcher.mockResolvedValueOnce(Response.json(cleanReport));
    rerunButton().click();
    await vi.waitFor(() => expect(container.textContent).toContain('Отчёт обновлён.'));
    expect(revokeUrl).toHaveBeenCalledWith('blob:first');
    downloadButton().click();
    expect(JSON.parse(await (createUrl.mock.calls[1][0] as Blob).text())).toEqual(cleanReport);
    expect(downloads[2]).toEqual({ href: 'blob:second', filename: 'fsd-inspector-report.json' });
    app!.unmount();
    app = undefined;
    expect(revokeUrl).toHaveBeenCalledWith('blob:second');
    expect(container.querySelector('a[download]')).toBeNull();
  });
});
