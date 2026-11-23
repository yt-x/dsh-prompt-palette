import test from 'node:test';
import assert from 'node:assert/strict';
import { SCHEMA_VERSION, CommandError, emptyLibrary, applyCommand } from '../lib/model.js';

const at = (n) => `2026-11-23T10:00:${String(n).padStart(2, '0')}.000Z`;

function fresh() {
  let lib = emptyLibrary(at(0));
  const call = (cmd, n = 1) => {
    const out = applyCommand(lib, cmd, at(n));
    lib = out.library;
    return out.result;
  };
  return { call, lib: () => lib };
}

test('createEntry 建立条目、默认变体与首个版本，且未标记有效', () => {
  const s = fresh();
  const r = s.call({ type: 'createEntry', entry: { title: '第一性原理', body: '从最基本事实重新推导' } });
  const lib = s.lib();
  assert.equal(lib.entries.length, 1);
  const e = lib.entries[0];
  assert.equal(e.title, '第一性原理');
  assert.equal(e.variants.length, 1);
  assert.equal(e.defaultVariantId, e.variants[0].id);
  assert.equal(e.variants[0].versions.length, 1);
  assert.equal(e.variants[0].versions[0].effective, false);
  assert.equal(r.entryId, e.id);
  assert.equal(lib.schemaVersion, SCHEMA_VERSION);
});

test('createEntry 拒绝空标题与空正文', () => {
  const s = fresh();
  assert.throws(() => s.call({ type: 'createEntry', entry: { title: '  ', body: 'x' } }), (err) => err instanceof CommandError && err.code === 'invalid-title');
  assert.throws(() => s.call({ type: 'createEntry', entry: { title: 'x', body: '   ' } }), (err) => err instanceof CommandError && err.code === 'invalid-body');
});

test('editBody 追加新版本并继承“修改前曾有效”，不覆盖旧版本', () => {
  const s = fresh();
  const r = s.call({ type: 'createEntry', entry: { title: 'T', body: 'v1' } });
  s.call({ type: 'setEffective', entryId: r.entryId, effective: true });
  s.call({ type: 'editBody', entryId: r.entryId, text: 'v2' });
  const v = s.lib().entries[0].variants[0];
  assert.equal(v.versions.length, 2);
  assert.equal(v.versions[0].text, 'v1');
  assert.equal(v.versions[0].effective, true);
  assert.equal(v.versions[1].text, 'v2');
  assert.equal(v.versions[1].effective, false);
  assert.equal(v.versions[1].prevEffective, true);
  assert.equal(v.currentVersionId, v.versions[1].id);
});

test('未标记正文修改后不产生“修改前曾有效”', () => {
  const s = fresh();
  const r = s.call({ type: 'createEntry', entry: { title: 'T', body: 'v1' } });
  s.call({ type: 'editBody', entryId: r.entryId, text: 'v2' });
  const v = s.lib().entries[0].variants[0];
  assert.equal(v.versions[1].prevEffective, false);
});

test('restoreVersion 切回旧版本并恢复其有效性标记', () => {
  const s = fresh();
  const r = s.call({ type: 'createEntry', entry: { title: 'T', body: 'v1' } });
  s.call({ type: 'setEffective', entryId: r.entryId, effective: true });
  s.call({ type: 'editBody', entryId: r.entryId, text: 'v2' });
  const v0 = s.lib().entries[0].variants[0];
  const oldId = v0.versions[0].id;
  s.call({ type: 'restoreVersion', entryId: r.entryId, variantId: v0.id, versionId: oldId });
  const v = s.lib().entries[0].variants[0];
  assert.equal(v.versions.length, 2);
  assert.equal(v.currentVersionId, oldId);
  assert.equal(v.versions[0].effective, true);
});

test('setEffective 只作用于当前版本', () => {
  const s = fresh();
  const r = s.call({ type: 'createEntry', entry: { title: 'T', body: 'v1' } });
  s.call({ type: 'editBody', entryId: r.entryId, text: 'v2' });
  s.call({ type: 'setEffective', entryId: r.entryId, effective: true });
  const v = s.lib().entries[0].variants[0];
  assert.equal(v.versions[0].effective, false);
  assert.equal(v.versions[1].effective, true);
});

test('addVariant 与 setDefaultVariant', () => {
  const s = fresh();
  const r = s.call({ type: 'createEntry', entry: { title: 'T', body: 'v1' } });
  const a = s.call({ type: 'addVariant', entryId: r.entryId, name: '正式版', text: 'body-a' });
  s.call({ type: 'setDefaultVariant', entryId: r.entryId, variantId: a.variantId });
  const e = s.lib().entries[0];
  assert.equal(e.variants.length, 2);
  assert.equal(e.defaultVariantId, a.variantId);
  assert.equal(e.variants[1].name, '正式版');
});

test('addVariant 拒绝重名变体', () => {
  const s = fresh();
  const r = s.call({ type: 'createEntry', entry: { title: 'T', body: 'v1' } });
  s.call({ type: 'addVariant', entryId: r.entryId, name: 'A', text: 'x' });
  assert.throws(() => s.call({ type: 'addVariant', entryId: r.entryId, name: 'A', text: 'y' }), (err) => err.code === 'duplicate-variant');
});

test('archiveEntry 与 restoreEntry 切换归档状态', () => {
  const s = fresh();
  const r = s.call({ type: 'createEntry', entry: { title: 'T', body: 'v1' } });
  s.call({ type: 'archiveEntry', entryId: r.entryId }, 2);
  assert.equal(s.lib().entries[0].archivedAt, at(2));
  s.call({ type: 'restoreEntry', entryId: r.entryId }, 3);
  assert.equal(s.lib().entries[0].archivedAt, null);
});

test('recordUsage 累加次数、记录最近使用并保留日志上限', () => {
  const s = fresh();
  const r = s.call({ type: 'createEntry', entry: { title: 'T', body: 'v1' } });
  for (let i = 1; i <= 3; i++) s.call({ type: 'recordUsage', entryId: r.entryId }, i);
  const usage = s.lib().entries[0].usage;
  assert.equal(usage.count, 3);
  assert.equal(usage.lastUsedAt, at(3));
  assert.equal(usage.log.length, 3);
  assert.equal(usage.log[0].at, at(1));
});

test('deleteEntry 移除条目', () => {
  const s = fresh();
  const r = s.call({ type: 'createEntry', entry: { title: 'T', body: 'v1' } });
  s.call({ type: 'deleteEntry', entryId: r.entryId });
  assert.equal(s.lib().entries.length, 0);
});

test('importEntries skip 跳过冲突、copy 另存副本', () => {
  const s = fresh();
  const r = s.call({ type: 'createEntry', entry: { title: 'T', body: 'v1' } });
  const payload = { schemaVersion: SCHEMA_VERSION, entries: [s.lib().entries[0]] };
  const skipped = s.call({ type: 'importEntries', payload, conflict: 'skip' });
  assert.equal(skipped.added, 0);
  assert.equal(skipped.skipped, 1);
  const copied = s.call({ type: 'importEntries', payload, conflict: 'copy' });
  assert.equal(copied.added, 1);
  const lib = s.lib();
  assert.equal(lib.entries.length, 2);
  assert.notEqual(lib.entries[1].id, lib.entries[0].id);
  assert.match(lib.entries[1].title, /副本/);
  assert.notEqual(lib.entries[1].variants[0].id, lib.entries[0].variants[0].id);
  assert.equal(r.entryId, lib.entries[0].id);
});

test('importEntries 拒绝非法格式', () => {
  const s = fresh();
  assert.throws(() => s.call({ type: 'importEntries', payload: { entries: 'nope' }, conflict: 'skip' }), (err) => err.code === 'invalid-format');
  assert.throws(() => s.call({ type: 'importEntries', payload: { schemaVersion: 99, entries: [] }, conflict: 'skip' }), (err) => err.code === 'invalid-format');
});

test('未知命令报错，且每次变更推进 rev 与 updatedAt', () => {
  const s = fresh();
  assert.throws(() => s.call({ type: 'nope' }), (err) => err.code === 'unknown-command');
  const before = s.lib().rev;
  s.call({ type: 'createEntry', entry: { title: 'T', body: 'b' } }, 5);
  assert.equal(s.lib().rev, before + 1);
  assert.equal(s.lib().updatedAt, at(5));
});

test('applyCommand 不修改传入的库对象', () => {
  const lib = emptyLibrary(at(0));
  const snapshot = JSON.stringify(lib);
  applyCommand(lib, { type: 'createEntry', entry: { title: 'T', body: 'b' } }, at(1));
  assert.equal(JSON.stringify(lib), snapshot);
});
