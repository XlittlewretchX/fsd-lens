import { describe, expect, it } from 'vitest';
import { matchPathGlob } from '../src/match-path-glob.js';

describe('matchPathGlob', () => {
  it.each([
    ['features/cart/index.ts', 'features/cart/index.ts', true],
    ['features/cart/index.ts', 'features/*/index.ts', true],
    ['features/cart/model/index.ts', 'features/*/index.ts', false],
    ['features/cart/index.ts', 'features/**/index.ts', true],
    ['features/cart/model/index.ts', 'features/**/index.ts', true],
    ['features/index.ts', 'features/**/index.ts', true],
    ['features/cart/index.ts', '**', true],
    ['features/cart/index.ts', '*.ts', false],
    ['features/cart/index.ts', '**/*.ts', true],
    ['entities/.internal/index.ts', 'entities/**/*.ts', true],
    ['shared/lib/😀.ts', 'shared/lib/?.ts', true],
    ['shared/lib/название с пробелами.ts', 'shared/lib/*.ts', true],
    ['features/cart/file.ts', 'features/cart/file?.ts', false],
    ['features/cart/file1.ts', 'features/cart/file?.ts', true],
    ['features/Cart/index.ts', 'features/cart/**', false],
    ['features/cart/index.tsx', 'features/cart/*.ts', false],
    ['prefix/features/cart/index.ts', 'features/**', false],
    ['features/cart/indexXts', '**/index.ts', false],
    ['shared/lib/a+b.ts', '**/a+b.ts', true],
  ])('matches %s against %s as %s', (path, pattern, expected) => {
    expect(matchPathGlob(path, pattern)).toBe(expected);
  });

  it('handles repeated wildcards without recursive backtracking', () => {
    expect(matchPathGlob(`shared/${'a'.repeat(300)}.ts`, `shared/${'*a'.repeat(150)}b.ts`)).toBe(
      false,
    );
    expect(
      matchPathGlob(`${'shared/'.repeat(100)}index.ts`, `${'**/'.repeat(100)}missing.ts`),
    ).toBe(false);
  });
});
