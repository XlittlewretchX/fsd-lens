import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { discoverSourceFiles, extractImports } from '../src/index.js';

async function readFixtureImports(project: 'typescript' | 'react') {
  const root = fileURLToPath(new URL(`../../../fixtures/imports/${project}/`, import.meta.url));
  const results = [];

  for (const file of await discoverSourceFiles(root)) {
    const source = await readFile(join(root, file), 'utf8');
    const imports = extractImports(file, source).map(({ specifier, kind, typeOnly }) => ({
      specifier,
      kind,
      typeOnly,
    }));
    if (imports.length > 0) results.push({ file, imports });
  }

  return results;
}

describe('extractImports', () => {
  it('extracts declarations, re-exports and dynamic imports from a TypeScript project', async () => {
    expect(await readFixtureImports('typescript')).toEqual([
      {
        file: 'src/index.ts',
        imports: [
          { specifier: './labels.js', kind: 'import', typeOnly: false },
          { specifier: './labels.js', kind: 'import', typeOnly: true },
          { specifier: './labels.js', kind: 'export', typeOnly: true },
          { specifier: './labels.js', kind: 'export', typeOnly: false },
          { specifier: './defaults.js', kind: 'dynamic', typeOnly: false },
        ],
      },
    ]);
  });

  it('extracts imports from JS, JSX and TSX in a React project', async () => {
    expect(await readFixtureImports('react')).toEqual([
      {
        file: 'src/CountBadge.jsx',
        imports: [{ specifier: './format-count.js', kind: 'import', typeOnly: false }],
      },
      {
        file: 'src/Counter.tsx',
        imports: [
          { specifier: 'react', kind: 'import', typeOnly: false },
          { specifier: './CountBadge.jsx', kind: 'import', typeOnly: false },
        ],
      },
      {
        file: 'src/format-count.js',
        imports: [{ specifier: './number-format.js', kind: 'export', typeOnly: false }],
      },
    ]);
  });

  it('reports one-based literal positions in multiline source with CRLF line endings', () => {
    const source = [
      "import './side-effects.js';",
      'import {',
      '  thing,',
      "} from './thing.js';",
      'const load = () => import(',
      "  './lazy.js',",
      ');',
    ].join('\r\n');

    expect(extractImports('main.ts', source)).toEqual([
      { specifier: './side-effects.js', kind: 'import', typeOnly: false, line: 1, column: 8 },
      { specifier: './thing.js', kind: 'import', typeOnly: false, line: 4, column: 8 },
      { specifier: './lazy.js', kind: 'dynamic', typeOnly: false, line: 6, column: 3 },
    ]);
  });

  it('distinguishes inline type bindings, mixed bindings and type expressions', () => {
    const source = `
import { type Options } from './options.js';
import defaults, { type Settings } from './settings.js';
export { type Config } from './config.js';
export { read, type Reader } from './reader.js';
type State = import('./state.js').State;
`;

    expect(
      extractImports('types.ts', source).map(({ specifier, kind, typeOnly }) => [
        specifier,
        kind,
        typeOnly,
      ]),
    ).toEqual([
      ['./options.js', 'import', true],
      ['./settings.js', 'import', false],
      ['./config.js', 'export', true],
      ['./reader.js', 'export', false],
      ['./state.js', 'import', true],
    ]);
  });

  it('recognizes a static template literal and skips computed paths and import-like text', () => {
    const source = [
      "// import './comment.js';",
      `const example = "import('./string.js')";`,
      'export { example };',
      'import(moduleName);',
      'import(`./${moduleName}.js`);',
      'import(`./known.js`);',
      'throw new Error("The parser must not run this source");',
    ].join('\n');

    expect(extractImports('main.js', source)).toEqual([
      { specifier: './known.js', kind: 'dynamic', typeOnly: false, line: 6, column: 8 },
    ]);
  });

  it('reports unsupported file formats explicitly', () => {
    expect(() => extractImports('component.svelte', '<p>Hello</p>')).toThrow(TypeError);
  });
});
