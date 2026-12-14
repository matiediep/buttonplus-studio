const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['.homeybuild/', '.localization-work/', '**/*.cjs', '**/*.mjs'] },
  {
    ...js.configs.recommended,
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: globals.node,
    },
    rules: {
      ...js.configs.recommended.rules,
      // Preserve the ESLint 8 rule scope during the tooling upgrade.
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off',
      'no-unused-vars': ['error', {
        args: 'none',
        ignoreRestSiblings: true,
        caughtErrors: 'none',
      }],
    },
  },
];
