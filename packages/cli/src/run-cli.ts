import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { initProject } from './init-project.js';
import {
  analyzeProject,
  loadProjectConfig,
  parseProjectConfig,
  type AnalysisResult,
  type ProjectConfig,
} from '@fsd/core';

export interface CliIO {
  cwd: string;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

const help = `Использование: fsd-lens analyze [каталог проекта] [параметры]
               fsd-lens serve [каталог проекта] [параметры]
               fsd-lens init [каталог проекта] [--source <каталог>] [--ci]

  --source <каталог>    Корень FSD-слоёв относительно проекта
  --ci                  Создать проверку GitHub Actions при init (npm, pnpm, Yarn)
  --config <файл>       JSON-конфигурация относительно текущего каталога
  --tsconfig <файл>     Конфигурация TypeScript относительно проекта
  --format <text|json>  Формат отчёта analyze (по умолчанию text)
  --port <число>       Порт serve (по умолчанию 3000, 0 — свободный порт)
  -h, --help           Показать справку

Каталог проекта по умолчанию: текущий каталог.
Конфигурация по умолчанию: fsd-lens.config.json в каталоге проекта.
init создаёт конфигурацию без перезаписи. По умолчанию выбирает src, если он есть, иначе корень проекта.
Коды завершения: 0 — нет ошибок, 1 — нарушения error, 2 — ошибка запуска.
serve работает до Ctrl+C или SIGTERM; нарушения не останавливают сервер.
serve печатает адрес локальной страницы отчёта; REST API доступен на том же порте.
`;

function terminalText(value: string): string {
  return value.replace(
    /\p{Cc}/gu,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

function textReport(result: AnalysisResult): string {
  const lines = result.diagnostics.map(
    (diagnostic) =>
      `${terminalText(diagnostic.source)}:${diagnostic.line}:${diagnostic.column} ` +
      `[${diagnostic.severity}] ${diagnostic.ruleId}\n  ${terminalText(diagnostic.message)}`,
  );
  const count = (severity: string) =>
    result.diagnostics.filter((diagnostic) => diagnostic.severity === severity).length;
  lines.push(
    `Файлов: ${result.graph.nodes.length}, зависимостей: ${result.graph.edges.length}.`,
    `Ошибок: ${count('error')}, предупреждений: ${count('warning')}, сообщений: ${count('info')}.`,
  );
  return `${lines.join('\n')}\n`;
}

export async function runCli(args: string[], io: CliIO): Promise<number> {
  try {
    const { values, positionals } = parseArgs({
      args,
      strict: true,
      allowPositionals: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        ci: { type: 'boolean' },
        source: { type: 'string' },
        config: { type: 'string' },
        tsconfig: { type: 'string' },
        format: { type: 'string' },
        port: { type: 'string' },
      },
    });
    const [command, directory = '.'] = positionals;
    if (values.help || args.length === 0) {
      io.stdout(help);
      return 0;
    }
    if (positionals.length > 2 || !['analyze', 'serve', 'init'].includes(command)) {
      throw new TypeError('Ожидается analyze, serve или init и не более одного каталога проекта');
    }
    const projectDirectory = resolve(io.cwd, directory);
    if (command === 'init') {
      for (const option of ['config', 'tsconfig', 'format', 'port'] as const) {
        if (values[option] !== undefined) throw new TypeError(`--${option} недоступен для init`);
      }
      io.stdout(await initProject(projectDirectory, values));
      return 0;
    }
    if (values.ci) throw new TypeError('--ci доступен только для init');
    if (values.format !== undefined && values.format !== 'text' && values.format !== 'json') {
      throw new TypeError('--format принимает только text или json');
    }
    if (command === 'serve' && values.format !== undefined) {
      throw new TypeError('--format доступен только для analyze');
    }
    if (command === 'analyze' && values.port !== undefined) {
      throw new TypeError('--port доступен только для serve');
    }
    if (values.port !== undefined && (!/^\d+$/u.test(values.port) || Number(values.port) > 65535)) {
      throw new TypeError('--port должен быть целым числом от 0 до 65535');
    }
    for (const option of ['config', 'source', 'tsconfig'] as const) {
      if (values[option] !== undefined && values[option].trim() === '') {
        throw new TypeError(`--${option} не может быть пустым`);
      }
    }

    const configFile =
      values.config === undefined
        ? resolve(projectDirectory, 'fsd-lens.config.json')
        : resolve(io.cwd, values.config);
    let config: ProjectConfig;
    try {
      config = await loadProjectConfig(configFile);
    } catch (error) {
      if (
        values.config !== undefined ||
        !(error instanceof Error) ||
        !('code' in error) ||
        error.code !== 'ENOENT'
      ) {
        throw error;
      }
      config = parseProjectConfig('{}');
    }
    if (values.source !== undefined) {
      config = {
        ...config,
        sourceDirectory: parseProjectConfig(JSON.stringify({ sourceDirectory: values.source }))
          .sourceDirectory,
      };
    }
    if (command === 'serve') {
      const { serveProject } = await import('./serve-project.js');
      return await serveProject(
        projectDirectory,
        {
          config,
          tsconfig: values.tsconfig,
          port: values.port === undefined ? undefined : Number(values.port),
        },
        io,
      );
    }
    const result = await analyzeProject(projectDirectory, { config, tsconfig: values.tsconfig });
    io.stdout(
      values.format === 'json' ? `${JSON.stringify(result, null, 2)}\n` : textReport(result),
    );
    return result.diagnostics.some((diagnostic) => diagnostic.severity === 'error') ? 1 : 0;
  } catch (error) {
    io.stderr(
      `fsd-lens: ${terminalText(error instanceof Error ? error.message : String(error))}\n`,
    );
    return 2;
  }
}
