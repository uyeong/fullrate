import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import importPlugin from 'eslint-plugin-import';
import { configs as tseslintConfigs } from 'typescript-eslint';

const config = defineConfig([
  js.configs.recommended,
  ...tseslintConfigs.recommended,
  importPlugin.flatConfigs.recommended,
  importPlugin.flatConfigs.typescript,
  prettier,
  {
    settings: {
      'import/resolver': { typescript: true },
    },
    rules: {
      // eslint-config-prettier가 이 규칙을 끄지만, 'all' 옵션은 Prettier와 부딪치지 않아서 다시 켠다.
      curly: ['error', 'all'],
      // 코어 규칙은 ESLint 11에서 빠진다. 그 전에 @stylistic/eslint-plugin의 같은 규칙으로 옮긴다.
      'padding-line-between-statements': [
        'error',
        {
          blankLine: 'never',
          prev: ['const', 'let', 'var'],
          next: ['const', 'let', 'var'],
        },
      ],
      'import/exports-last': 'error',
      'import/group-exports': 'error',
      'import/no-default-export': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { fixStyle: 'separate-type-imports' },
      ],
      'import/consistent-type-specifier-style': ['error', 'prefer-top-level'],
      'import/order': [
        'error',
        {
          groups: [
            'builtin',
            'external',
            'internal',
            ['parent', 'sibling', 'index'],
            'type',
          ],
          'newlines-between': 'always',
          alphabetize: { order: 'asc', caseInsensitive: true },
        },
      ],
    },
  },
  {
    // 설정 파일은 도구가 default export를 요구한다.
    files: ['**/*.config.{ts,mts,mjs}'],
    rules: {
      'import/no-default-export': 'off',
    },
  },
  globalIgnores(['dist/**', 'dist-demo/**', 'coverage/**']),
]);

export default config;
