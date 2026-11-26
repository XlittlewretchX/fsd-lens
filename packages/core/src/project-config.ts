import { readFile } from 'node:fs/promises';
import type { SliceIsolationOptions } from './rules/check-slice-isolation.js';
import type { PublicApiOptions } from './rules/check-public-api.js';
import type { CrossApiOptions } from './rules/check-cross-api.js';
import type { Diagnostic } from './rules/diagnostic.js';
import type { ImportRestriction } from './rules/check-restricted-imports.js';

export const ruleIds = [
  'layer-direction',
  'slice-isolation',
  'public-api',
  'cycles',
  'unresolved-import',
  'cross-api',
  'restricted-imports',
] as const;

export type RuleId = (typeof ruleIds)[number];
export type RuleSeverity = Diagnostic['severity'] | 'off';

export interface RuleException {
  rules: readonly RuleId[];
  source: string;
  target?: string;
}

export interface ProjectConfig {
  sourceDirectory: string;
  rules: Record<RuleId, RuleSeverity>;
  sliceIsolation: SliceIsolationOptions;
  publicApi: PublicApiOptions;
  crossApi: Omit<CrossApiOptions, 'severity'>;
  exceptions: readonly RuleException[];
  restrictedImports: readonly ImportRestriction[];
}

const slicedLayers = ['pages', 'widgets', 'features', 'entities'] as const;

function invalid(path: string, expectation: string): never {
  throw new TypeError(`${path}: ${expectation}`);
}

function object(value: unknown, path: string, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return invalid(path, 'ожидается объект');
  }
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) invalid(`${path}.${key}`, 'неизвестное поле');
  }
  return value as Record<string, unknown>;
}

function array<T>(value: unknown, path: string, item: (value: unknown, path: string) => T): T[] {
  if (!Array.isArray(value)) return invalid(path, 'ожидается массив');
  return value.map((value: unknown, index) => item(value, `${path}[${index}]`));
}

function choice<T extends string>(value: unknown, path: string, choices: readonly T[]): T {
  const match = choices.find((candidate) => candidate === value);
  return match ?? invalid(path, `ожидается одно из значений ${choices.join(', ')}`);
}

function relativePath(value: unknown, path: string): string {
  if (
    typeof value !== 'string' ||
    /[\\\0:]/.test(value) ||
    value.split('/').some((part) => !part.trim() || part === '.' || part === '..')
  ) {
    return invalid(path, 'ожидается относительный путь с разделителем / без . и ..');
  }
  return value;
}

function sliceName(value: unknown, path: string): string {
  const name = relativePath(value, path);
  if (name.includes('/')) invalid(path, 'ожидается имя одного слайса');
  return name;
}

function pathPattern(value: unknown, path: string): string {
  const pattern = relativePath(value, path);
  if (
    pattern.startsWith('!') ||
    /[[\]{}()]/.test(pattern) ||
    pattern.split('/').some((part) => part.includes('**') && part !== '**')
  ) {
    invalid(path, 'поддерживаются только *, ? и ** как отдельный сегмент пути');
  }
  return pattern;
}

function withDefault(value: unknown, fallback: unknown): unknown {
  return value === undefined ? fallback : value;
}

function allowedLayers(value: unknown, path: string) {
  return array(value, path, (value, path) => choice(value, path, slicedLayers));
}

/** Parses strict JSON and validates all fields without executing project code. */
export function parseProjectConfig(source: string): ProjectConfig {
  const input = object(JSON.parse(source), '$', [
    'sourceDirectory',
    'rules',
    'sliceIsolation',
    'publicApi',
    'crossApi',
    'exceptions',
    'restrictedImports',
  ]);
  const sourceDirectory =
    input.sourceDirectory === undefined || input.sourceDirectory === '.'
      ? '.'
      : relativePath(input.sourceDirectory, '$.sourceDirectory');
  const rules: ProjectConfig['rules'] = {
    'layer-direction': 'error',
    'slice-isolation': 'error',
    'public-api': 'warning',
    cycles: 'warning',
    'unresolved-import': 'warning',
    'cross-api': 'warning',
    'restricted-imports': 'error',
  };
  if (input.rules !== undefined) {
    const values = object(input.rules, '$.rules', ruleIds);
    for (const ruleId of ruleIds) {
      if (values[ruleId] !== undefined) {
        rules[ruleId] = choice(values[ruleId], `$.rules.${ruleId}`, [
          'error',
          'warning',
          'info',
          'off',
        ]);
      }
    }
  }

  const isolation = object(withDefault(input.sliceIsolation, {}), '$.sliceIsolation', [
    'allowedLayers',
    'allowedPairs',
  ]);
  const sliceIsolation: SliceIsolationOptions = {
    allowedLayers: allowedLayers(
      withDefault(isolation.allowedLayers, []),
      '$.sliceIsolation.allowedLayers',
    ),
    allowedPairs: array(
      withDefault(isolation.allowedPairs, []),
      '$.sliceIsolation.allowedPairs',
      (value, path) => {
        const pair = object(value, path, ['layer', 'from', 'to']);
        return {
          layer: choice(pair.layer, `${path}.layer`, slicedLayers),
          from: sliceName(pair.from, `${path}.from`),
          to: sliceName(pair.to, `${path}.to`),
        };
      },
    ),
  };

  const publicApiInput = object(withDefault(input.publicApi, {}), '$.publicApi', ['crossApi']);
  const publicApi: PublicApiOptions = {};
  if (publicApiInput.crossApi !== undefined) {
    const policy = object(publicApiInput.crossApi, '$.publicApi.crossApi', ['allowedLayers']);
    publicApi.crossApi = {
      allowedLayers: allowedLayers(
        withDefault(policy.allowedLayers, ['entities']),
        '$.publicApi.crossApi.allowedLayers',
      ),
    };
  }

  const crossApiInput = object(withDefault(input.crossApi, {}), '$.crossApi', [
    'enabled',
    'allowedLayers',
    'exceptions',
  ]);
  const enabled = withDefault(crossApiInput.enabled, false);
  if (typeof enabled !== 'boolean') invalid('$.crossApi.enabled', 'ожидается boolean');
  const crossApi: ProjectConfig['crossApi'] = {
    enabled,
    allowedLayers: allowedLayers(
      withDefault(crossApiInput.allowedLayers, ['entities']),
      '$.crossApi.allowedLayers',
    ),
    exceptions: array(
      withDefault(crossApiInput.exceptions, []),
      '$.crossApi.exceptions',
      (value, path) => {
        const pair = object(value, path, ['source', 'target']);
        return {
          source: relativePath(pair.source, `${path}.source`),
          target: relativePath(pair.target, `${path}.target`),
        };
      },
    ),
  };

  const exceptions = array(withDefault(input.exceptions, []), '$.exceptions', (value, path) => {
    const exception = object(value, path, ['rules', 'source', 'target']);
    const rules = array(exception.rules, `${path}.rules`, (value, path) =>
      choice(value, path, ruleIds),
    );
    if (rules.length === 0) invalid(`${path}.rules`, 'укажите хотя бы одно правило');
    const result: RuleException = {
      rules,
      source: pathPattern(exception.source, `${path}.source`),
    };
    if (exception.target !== undefined)
      result.target = pathPattern(exception.target, `${path}.target`);
    return result;
  });

  const restrictionIds = new Set<string>();
  const restrictedImports = array(
    withDefault(input.restrictedImports, []),
    '$.restrictedImports',
    (value, path) => {
      const restriction = object(value, path, ['id', 'source', 'target', 'message']);
      const { id, message } = restriction;
      if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id)) {
        invalid(
          `${path}.id`,
          'ожидается идентификатор из строчных латинских букв, цифр и дефисов, начиная с буквы',
        );
      }
      if (restrictionIds.has(id))
        invalid(`${path}.id`, 'идентификатор ограничения должен быть уникальным');
      restrictionIds.add(id);
      const result: ImportRestriction = {
        id,
        source: pathPattern(restriction.source, `${path}.source`),
        target: pathPattern(restriction.target, `${path}.target`),
      };
      if (message !== undefined) {
        if (typeof message !== 'string' || !message.trim())
          invalid(`${path}.message`, 'ожидается непустая строка');
        result.message = message;
      }
      return result;
    },
  );

  return {
    sourceDirectory,
    rules,
    sliceIsolation,
    publicApi,
    crossApi,
    exceptions,
    restrictedImports,
  };
}

/** Reads the explicitly selected JSON configuration; missing files remain errors. */
export async function loadProjectConfig(filePath: string): Promise<ProjectConfig> {
  const source = await readFile(filePath, 'utf8');
  try {
    return parseProjectConfig(source);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    const ErrorType = error instanceof SyntaxError ? SyntaxError : TypeError;
    throw new ErrorType(`${filePath}: ${error.message}`, { cause: error });
  }
}
