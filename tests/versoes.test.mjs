import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { calcular, desatualizados, listar, PUBLICO } from '../ferramentas/versoes.mjs';

test('os ?v= de public/ estão em dia', () => {
  assert.deepEqual(desatualizados().map(([f]) => relative(PUBLICO, f)), [], 'rode: npm run versoes');
});
test('todo import de um arquivo do site leva ?v=', () => {
  const sem = listar().filter((f) => !/[\\/]vendor[\\/]/.test(f)).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/(?:from\s+|import\s*\(?\s*)'(\.{0,2}\/[^'?]+\.m?js)'/g)].map((m) => relative(PUBLICO, f) + ' → ' + m[1]));
  assert.deepEqual(sem, []);
});
test('mudar um arquivo muda a versão dele e a de quem o usa, e só essas', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'versoes-')); mkdirSync(join(raiz, 'app'));
  const por = (n, t) => writeFileSync(join(raiz, n), t);
  por('index.html', '<script src="/app/a.js?v=1"></script><script src="/app/d.js?v=1"></script>');
  por('app/a.js', "import { b } from './b.js?v=1';"); por('app/b.js', 'export const b = 1;'); por('app/d.js', "import './e.js?v=1';"); por('app/e.js', "import './d.js?v=1';");
  const v = () => { const m = {}; for (const [, t] of calcular(raiz)) for (const x of t.matchAll(/(\w)\.js\?v=(\w+)/g)) { assert.ok(!m[x[1]] || m[x[1]] === x[2], 'uma versão só por arquivo'); m[x[1]] = x[2]; } return m; };
  const antes = v(); por('app/b.js', 'export const b = 2;'); const depois = v();
  assert.notEqual(antes.b, depois.b); assert.notEqual(antes.a, depois.a); assert.equal(antes.d, depois.d); assert.equal(antes.e, depois.e);
  por('app/e.js', "import './d.js?v=1'; // mudou"); const fim = v();
  assert.notEqual(depois.d, fim.d, 'dois que usam um ao outro mudam juntos'); assert.notEqual(depois.e, fim.e);
});
test('os arquivos guardados por 1 dia existem e têm versão no index.html', () => {
  const h = readFileSync(join(PUBLICO, '_headers'), 'utf8'), todos = [...listar()].map((f) => readFileSync(f, 'utf8')).join('\n');
  for (const [, n] of h.matchAll(/^\/([\w-]+\.(?:js|css))\n {2}Cache-Control: public/gm)) { assert.ok(readdirSync(PUBLICO).includes(n), n); assert.ok(todos.includes(`/${n}?v=`), n + ' sem ?v='); }
  assert.match(h, /\/sw\.js\n {2}Cache-Control: no-cache/);
});
