import { readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import type { AnalysisResult } from '@fsd/core/contracts';
import { test, expect } from './report.fixture';

async function downloadReport(page: Page): Promise<AnalysisResult> {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать JSON', exact: true }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe('fsd-inspector-report.json');
  expect(await download.failure()).toBeNull();
  return JSON.parse(await readFile(await download.path(), 'utf8')) as AnalysisResult;
}

test('serve supports filtering, source inspection, reanalysis and complete JSON downloads', async ({
  page,
  reportProject,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const { url, directory } = reportProject;
  await page.goto(url);
  await expect(
    page.getByRole('heading', { name: 'Отчёт об архитектуре', exact: true }),
  ).toBeVisible();
  const rows = page.getByRole('list', { name: 'Диагностики', exact: true }).getByRole('button');
  await expect(rows).toHaveCount(2);
  const result = await page.request.get(`${url}/api/analysis`);
  expect(result.status()).toBe(200);
  const original = (await result.json()) as AnalysisResult;
  expect(original.diagnostics.map(({ ruleId }) => ruleId).sort()).toEqual([
    'cross-api',
    'public-api',
  ]);

  await page.getByRole('combobox', { name: 'Правило', exact: true }).selectOption('public-api');
  await page
    .getByRole('combobox', { name: 'Слой источника', exact: true })
    .selectOption('entities');
  await page.getByRole('combobox', { name: 'Серьёзность', exact: true }).selectOption('warning');
  await expect(rows).toHaveCount(1);
  await expect(rows).toHaveAttribute('aria-pressed', 'true');
  const filters = page.getByRole('form', { name: 'Фильтры диагностик', exact: true });
  await expect(filters.getByRole('status')).toHaveText('Показано 1 из 2');
  await page.getByRole('combobox', { name: 'Серьёзность', exact: true }).selectOption('error');
  await expect(
    page.getByText('Нет диагностик по выбранным фильтрам.', { exact: true }),
  ).toBeVisible();
  await filters.getByRole('button', { name: 'Сбросить фильтры', exact: true }).click();
  await expect(rows).toHaveCount(2);

  await rows.filter({ hasText: 'Некорректный адресный Public API' }).click();
  const details = page.getByRole('complementary', { name: 'Подробности', exact: true });
  await expect(details.getByRole('heading', { level: 3 })).toHaveText(
    'Некорректный адресный Public API',
  );
  const code = page.getByRole('region', { name: 'Фрагмент исходного кода', exact: true });
  await expect(code.locator('[aria-current="location"]')).toContainText(
    '../../song/@x/playlist.js',
  );
  await expect(details).toContainText('Выделена строка 2 · столбец 43');
  await page.getByRole('combobox', { name: 'Редактор', exact: true }).selectOption('webstorm');
  await expect(
    page.getByRole('link', { name: 'Открыть в редакторе', exact: true }),
  ).toHaveAttribute('href', /^webstorm:\/\/open\?file=.*&line=2&column=43$/u);

  await page.getByRole('combobox', { name: 'Правило', exact: true }).selectOption('cross-api');
  await expect(rows).toHaveCount(1);
  expect(await downloadReport(page)).toEqual(original);
  const filename = join(directory, 'src/entities/artist/model/artist.ts');
  const source = await readFile(filename, 'utf8');
  await writeFile(filename, source.replace('../../song/@x/playlist.js', '../../song/@x/artist.js'));
  const rerun = page.waitForResponse(
    (response) =>
      response.url() === `${url}/api/analysis` && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Повторить анализ', exact: true }).click();
  expect((await rerun).status()).toBe(200);
  await expect(page.getByText('Отчёт обновлён.', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', {
      name: 'Нарушений по включённым правилам не найдено.',
      exact: true,
    }),
  ).toBeVisible();
  const updated = (await (await page.request.get(`${url}/api/analysis`)).json()) as AnalysisResult;
  expect(updated.graph.nodes).toHaveLength(4);
  expect(updated.diagnostics).toEqual([]);
  expect(await downloadReport(page)).toEqual(updated);
  expect(errors).toEqual([]);
});

test('keeps the previous report on failure and refreshes the same diagnostic source after recovery', async ({
  page,
  reportProject,
}) => {
  const { url, directory } = reportProject;
  await page.goto(url);
  await page.getByRole('combobox', { name: 'Серьёзность', exact: true }).selectOption('warning');
  const rows = page.getByRole('list', { name: 'Диагностики', exact: true }).getByRole('button');
  await expect(rows).toHaveCount(1);
  const code = page.getByRole('region', { name: 'Фрагмент исходного кода', exact: true });
  await expect(code).toContainText('../../song/@x/playlist.js');
  const original = (await (await page.request.get(`${url}/api/analysis`)).json()) as AnalysisResult;
  const broken = join(directory, 'src/Broken.vue');
  await writeFile(broken, '<script setup>');
  const failed = page.waitForResponse(
    (response) =>
      response.url() === `${url}/api/analysis` && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Повторить анализ', exact: true }).click();
  expect((await failed).status()).toBe(503);
  await expect(page.getByRole('alert')).toContainText('Показан последний успешный отчёт.');
  await expect(rows).toHaveCount(1);
  await expect(rows).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('combobox', { name: 'Серьёзность', exact: true })).toHaveValue(
    'warning',
  );
  expect(await downloadReport(page)).toEqual(original);

  await rm(broken);
  const filename = join(directory, 'src/entities/artist/model/artist.ts');
  const source = await readFile(filename, 'utf8');
  await writeFile(filename, source.replace('\n\n', '\n// Updated source context\n'));
  await page.getByRole('button', { name: 'Повторить анализ', exact: true }).click();
  await expect(page.getByText('Отчёт обновлён.', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Серьёзность', exact: true })).toHaveValue(
    'warning',
  );
  await expect(rows).toHaveCount(1);
  await expect(rows).toHaveAttribute('aria-pressed', 'true');
  await expect(code).toContainText('// Updated source context');
  await expect(code.locator('[aria-current="location"]')).toContainText(
    '../../song/@x/playlist.js',
  );
});
