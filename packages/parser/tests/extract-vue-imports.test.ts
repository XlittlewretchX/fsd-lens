import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { extractImports } from '../src/index.js';

describe('extractImports for Vue SFCs', () => {
  it('extracts re-exports, type and value imports, and dynamic imports from both script blocks', async () => {
    const fixture = new URL('../../../fixtures/imports/vue/src/ProjectPanel.vue', import.meta.url);
    const source = await readFile(fixture, 'utf8');

    expect(extractImports('ProjectPanel.vue', source)).toEqual([
      { specifier: './labels', kind: 'export', typeOnly: false, line: 2, column: 30 },
      { specifier: './PanelTitle.vue', kind: 'import', typeOnly: false, line: 6, column: 24 },
      { specifier: './labels', kind: 'import', typeOnly: true, line: 7, column: 33 },
      { specifier: './labels', kind: 'dynamic', typeOnly: false, line: 10, column: 39 },
    ]);
  });

  it('keeps document order and full-file columns for inline scripts with CRLF', () => {
    const source = [
      '<template><main>Project</main></template>',
      '<script setup',
      '  lang="ts">import type { Props } from "./props";</script>',
      '<script lang="ts">export { value } from "./value";</script>',
    ].join('\r\n');

    expect(extractImports('Inline.vue', source)).toEqual([
      { specifier: './props', kind: 'import', typeOnly: true, line: 3, column: 40 },
      { specifier: './value', kind: 'export', typeOnly: false, line: 4, column: 41 },
    ]);
  });

  it('uses JavaScript for a script without lang', () => {
    expect(extractImports('Default.vue', '<script>import "./startup";</script>')).toEqual([
      { specifier: './startup', kind: 'import', typeOnly: false, line: 1, column: 16 },
    ]);
  });

  it.each(['jsx', 'tsx'])('recognizes imports inside %s expressions', (lang) => {
    const source = `<script setup lang="${lang}">\nconst view = <button onClick={() => import('./lazy')}>Load</button>;\n</script>`;

    expect(extractImports('Render.vue', source)).toEqual([
      { specifier: './lazy', kind: 'dynamic', typeOnly: false, line: 2, column: 44 },
    ]);
  });

  it('ignores import-like text in templates, styles and custom blocks', () => {
    const source = `
<template><p>import('./template')</p></template>
<style>@import './theme.css';</style>
<docs>import './example';</docs>
`;

    expect(extractImports('TemplateOnly.vue', source)).toEqual([]);
  });

  it('limits extraction to inline scripts', () => {
    expect(extractImports('External.vue', '<script src="./external.js"></script>')).toEqual([]);
  });

  it('reports a malformed SFC with the file name', () => {
    expect(() => extractImports('Broken.vue', '<script>import "./broken";')).toThrow(
      /Broken\.vue:.*missing end tag/i,
    );
  });

  it('reports an unsupported script language explicitly', () => {
    const source = '<script lang="coffee">square = (x) -> x * x</script>';

    expect(() => extractImports('Coffee.vue', source)).toThrow(/Coffee\.vue:.*"coffee"/);
  });
});
