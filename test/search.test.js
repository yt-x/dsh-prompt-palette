import test from 'node:test';
import assert from 'node:assert/strict';
import { searchEntries } from '../lib/search.js';

function entry(over) {
  return {
    id: over.id,
    title: over.title ?? '',
    scene: over.scene ?? '',
    favorite: over.favorite ?? false,
    archivedAt: over.archivedAt ?? null,
    defaultVariantId: 'v',
    variants: [{ id: 'v', name: over.variantName ?? '', currentVersionId: 'x', versions: [{ id: 'x', text: over.body ?? '' }] }],
    usage: { count: 0, lastUsedAt: over.lastUsedAt ?? null, log: [] },
  };
}

test('标题命中排在正文命中之前', () => {
  const items = [
    entry({ id: 'a', title: '周报草稿', body: '把本周产出按项目分组' }),
    entry({ id: 'b', title: '复盘模板', body: '周报里要写清风险' }),
  ];
  const out = searchEntries(items, '周报');
  assert.deepEqual(out.map((x) => x.entryId), ['a', 'b']);
});

test('支持子序列模糊匹配', () => {
  const items = [entry({ id: 'a', title: 'Prompt 打磨' })];
  assert.equal(searchEntries(items, 'prmt').length, 1);
});

test('归档条目不参与搜索', () => {
  const items = [
    entry({ id: 'a', title: '周报' }),
    entry({ id: 'b', title: '周报归档', archivedAt: '2026-11-01T00:00:00.000Z' }),
  ];
  assert.deepEqual(searchEntries(items, '周报').map((x) => x.entryId), ['a']);
});

test('空查询按收藏与最近使用排序', () => {
  const items = [
    entry({ id: 'a', title: 'A', lastUsedAt: '2026-11-01T00:00:00.000Z' }),
    entry({ id: 'b', title: 'B', favorite: true }),
    entry({ id: 'c', title: 'C', lastUsedAt: '2026-11-02T00:00:00.000Z' }),
  ];
  assert.deepEqual(searchEntries(items, '  ').map((x) => x.entryId), ['b', 'c', 'a']);
});

test('无命中返回空数组', () => {
  const items = [entry({ id: 'a', title: '周报' })];
  assert.deepEqual(searchEntries(items, 'zzzz'), []);
});

test('变体名与场景可被搜到', () => {
  const items = [
    entry({ id: 'a', title: 'X', variantName: '简洁版' }),
    entry({ id: 'b', title: 'Y', scene: '代码评审' }),
  ];
  assert.deepEqual(searchEntries(items, '简洁').map((x) => x.entryId), ['a']);
  assert.deepEqual(searchEntries(items, '代码评审').map((x) => x.entryId), ['b']);
});

test('正文命中返回片段', () => {
  const items = [entry({ id: 'a', title: 'X', body: '先列事实再列假设最后给结论' })];
  const [hit] = searchEntries(items, '假设');
  assert.ok(hit.snippet && hit.snippet.includes('假设'));
});
