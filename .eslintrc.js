module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 2020,
    sourceType: 'module',
    ecmaFeatures: { jsx: true },
  },
  settings: {
    react: { version: 'detect' },
  },
  extends: [
    'eslint:recommended',
    'plugin:react/recommended',
    'plugin:react-hooks/recommended',
    'plugin:@typescript-eslint/recommended',
    'prettier',
  ],
  plugins: ['react', 'react-hooks', '@typescript-eslint'],
  rules: {
    'no-console': ['warn', { allow: ['warn', 'error'] }],
    'react/react-in-jsx-scope': 'off', // React 17+ JSX transform
    'react/prop-types': 'off', // Using TypeScript for type checking
    '@typescript-eslint/no-explicit-any': 'warn',
    '@typescript-eslint/no-unused-vars': [
      'warn',
      // `const { id, ...rest } = row` is how this codebase drops a column before
      // re-inserting; the dropped name is the point, not an oversight.
      { argsIgnorePattern: '^_', ignoreRestSiblings: true },
    ],
    '@typescript-eslint/no-require-imports': 'off',
    'no-unused-vars': 'off', // Use TS version instead
    'react/no-unescaped-entities': 'warn',
    'react-hooks/rules-of-hooks': 'error',
    'react-hooks/exhaustive-deps': 'warn',
  },
  env: {
    browser: true,
    es2020: true,
    node: true,
  },
  overrides: [
    {
      // Test files and mocks get jest globals
      files: ['**/__tests__/**/*', '**/*.test.*', '**/__mocks__/**/*', 'src/setupTests.*'],
      env: { jest: true },
      rules: {
        // Tests use require() to re-import a module after resetting its mocks.
        '@typescript-eslint/no-var-requires': 'off',
      },
    },
  ],
  ignorePatterns: [
    'node_modules/',
    'dist/',
    'build/',
    'public/bundle.js',
    '*.config.js',
    'scripts/',
  ],
};
