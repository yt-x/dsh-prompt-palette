import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 回归：client 半区的模块 id 必须与包名一致。
// client-modules 按包名登记工厂；id 不一致会让宿主报
// `client-modules: <pkg> import failed` 或 `duplicate factory registration` 并在启动时崩溃。
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8');

test('client.js 的模块 id 与包名一致', () => {
  const match = client.match(/__ModuleLoader__\.load\(\{\s*\n\s*id:\s*'([^']+)'/);
  assert.ok(match, '未找到 __ModuleLoader__.load 的 id');
  assert.equal(match[1], pkg.name);
});

test('client.js 不再使用 @local/ 前缀的 id', () => {
  assert.equal(/id:\s*'@local\//.test(client), false);
});
