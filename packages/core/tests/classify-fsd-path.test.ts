import { describe, expect, it } from 'vitest';
import { classifyFsdPath } from '../src/index.js';

describe('classifyFsdPath', () => {
  it.each([
    ['pages/home/ui/HomePage.vue', 'pages', 'home', 'ui'],
    ['widgets/header/config/settings.ts', 'widgets', 'header', 'config'],
    ['features/search/ui/inputs/Search.tsx', 'features', 'search', 'ui'],
    ['entities/project/api/project.ts', 'entities', 'project', 'api'],
    ['entities/project/mapping/converter.ts', 'entities', 'project', 'mapping'],
    ['pages/home/index.ts', 'pages', 'home', null],
    ['features/index.ts', 'features', null, null],
    ['app/router/index.ts', 'app', null, 'router'],
    ['app/main.ts', 'app', null, null],
    ['shared/ui/button/index.ts', 'shared', null, 'ui'],
    ['shared/styles/index.css', 'shared', null, 'styles'],
    ['shared/index.ts', 'shared', null, null],
  ])('classifies %s by its directories', (path, layer, slice, segment) => {
    expect(classifyFsdPath(path)).toEqual({ layer, slice, segment });
  });

  it.each([
    'index.ts',
    'app',
    'tools/features/search/ui/Search.tsx',
    'processes/checkout/model/state.ts',
    'Features/search/ui/Search.tsx',
    '/features/search/ui/Search.tsx',
    'features/search/../ui/Search.tsx',
    'features/search/',
  ])('returns null for %s', (path) => {
    expect(classifyFsdPath(path)).toBeNull();
  });
});
