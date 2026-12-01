import js from '@eslint/js';
import ts from 'typescript-eslint';
import vue from 'eslint-plugin-vue';
import prettier from 'eslint-config-prettier/flat';
import globals from 'globals';

export default ts.config(
  {
    ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**', '.data/**', '.pnpm-store/**'],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...vue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: ts.parser } },
  },
  prettier,
  {
    files: ['apps/web/src/**/*.vue'],
    languageOptions: { globals: globals.browser },
    rules: {
      'vue/block-order': ['error', { order: ['template', 'script', 'style'] }],
      'vue/block-lang': ['error', { style: { lang: 'scss' } }],
      'vue/component-api-style': ['error', ['script-setup']],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'VariableDeclarator[id.name=/Labels$/][init.type="ObjectExpression"]',
          message: 'Move static label dictionaries to the slice config segment.',
        },
      ],
    },
  },
);
