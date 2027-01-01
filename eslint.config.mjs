/* Verificador do código (npm run verificar): nomes que não existem, o que ficou sem uso e enganos comuns. Não muda o estilo. */
import js from '@eslint/js';
import globals from 'globals';

const regras = {
  ...js.configs.recommended.rules,
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
  'no-empty': ['error', { allowEmptyCatch: true }],
  'no-useless-escape': 'off',
  'no-setter-return': 'off',
  'no-control-regex': 'off', // os trechos da busca usam \x01 e \x02 como marcas
};
export default [
  { ignores: ['**/vendor/**', 'node_modules/**', 'android/**', '.wrangler/**'] },
  { files: ['public/app/**/*.js', 'functions/**/*.js'], languageOptions: { sourceType: 'module', globals: globals.browser }, rules: regras },
  { files: ['public/*.js', 'public/ipm/*.js'], languageOptions: { sourceType: 'script', globals: { ...globals.browser, ...globals.serviceworker, supabase: 'readonly', Chart: 'readonly', module: 'writable' } }, rules: regras },
  { files: ['tests/**/*.mjs', 'ferramentas/**/*.mjs', 'supabase/functions/**/*.js'], languageOptions: { sourceType: 'module', globals: { ...globals.node, Deno: 'readonly', window: 'writable' } }, rules: regras },
];
