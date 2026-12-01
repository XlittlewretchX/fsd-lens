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
  vi.unstubAllGlobals();
});

function mount() {
  container = document.createElement('div');
  document.body.append(container);
  app = createApp(HomePage);
  app.mount(container);
}

async function show(result = report) {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(result)));
  vi.stubGlobal('fetch', fetcher);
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
    vi.stubGlobal('fetch', fetcher);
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
    vi.stubGlobal('fetch', fetcher);
    mount();
    await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).not.toBeNull());
    expect(container.textContent).not.toContain('Нарушений по включённым правилам не найдено');
    container.querySelector('button')!.click();
    await vi.waitFor(() => expect(diagnostics()).toHaveLength(4));
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
