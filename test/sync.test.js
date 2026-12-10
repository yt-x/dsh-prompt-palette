import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  decideSync,
  validateSyncConfig,
  redactSyncConfig,
  normalizeRemoteDir,
  inspectRemoteLibrary,
  conflictFileName,
} from '../lib/sync.js';

test('判定：远端没有库且本地有内容 → 首次上传', () => {
  const out = decideSync({ localRev: 7, baseRev: null, remoteRev: null, remoteExists: false });
  assert.equal(out.action, 'first-push');
});

test('判定：远端没有库且本地为空 → 无事可做', () => {
  const out = decideSync({ localRev: 0, remoteExists: false });
  assert.equal(out.action, 'in-sync');
});

test('判定：本地为空、远端有库、从未同步 → 首次下载', () => {
  const out = decideSync({ localRev: 0, baseRev: null, remoteRev: 12, remoteExists: true });
  assert.equal(out.action, 'first-pull');
});

test('判定：两侧都有内容且从未同步 → 冲突，不自动选边', () => {
  const out = decideSync({ localRev: 4, baseRev: null, remoteRev: 9, remoteExists: true });
  assert.equal(out.action, 'conflict');
});

test('判定：只有本地前进 → 推送', () => {
  assert.equal(decideSync({ localRev: 11, baseRev: 10, remoteRev: 10, remoteExists: true }).action, 'push');
});

test('判定：只有远端前进 → 拉取', () => {
  assert.equal(decideSync({ localRev: 10, baseRev: 10, remoteRev: 14, remoteExists: true }).action, 'pull');
});

test('判定：两侧都前进 → 冲突', () => {
  assert.equal(decideSync({ localRev: 12, baseRev: 10, remoteRev: 14, remoteExists: true }).action, 'conflict');
});

test('判定：两侧都没动 → 一致', () => {
  assert.equal(decideSync({ localRev: 10, baseRev: 10, remoteRev: 10, remoteExists: true }).action, 'in-sync');
});

test('配置校验：缺地址、缺用户名、缺密码分别报错', () => {
  assert.equal(validateSyncConfig({}).code, 'missing-url');
  assert.equal(validateSyncConfig({ baseUrl: 'https://dav.jianguoyun.com/dav/' }).code, 'missing-username');
  assert.equal(
    validateSyncConfig({ baseUrl: 'https://dav.jianguoyun.com/dav/', username: 'me@example.com' }).code,
    'missing-password',
  );
});

test('配置校验：非 http(s) 与含 .. 的目录被拒绝', () => {
  assert.equal(validateSyncConfig({ baseUrl: 'ftp://x/y', username: 'u', password: 'p' }).code, 'invalid-url');
  assert.equal(
    validateSyncConfig({ baseUrl: 'https://dav.jianguoyun.com/dav/', username: 'u', password: 'p', remoteDir: '/a/../b' }).code,
    'invalid-dir',
  );
});

test('配置校验：合法输入被规范化，末尾斜杠被去掉', () => {
  const out = validateSyncConfig({
    baseUrl: 'https://dav.jianguoyun.com/dav/',
    username: ' me@example.com ',
    password: 'app-pass',
    remoteDir: 'dsh//palette/',
  });
  assert.equal(out.ok, true);
  assert.equal(out.config.baseUrl, 'https://dav.jianguoyun.com/dav');
  assert.equal(out.config.username, 'me@example.com');
  assert.equal(out.config.remoteDir, '/dsh/palette');
  assert.equal(out.config.remoteFile, 'dsh-prompt-palette/library.json');
});

test('配置摘要绝不包含密码', () => {
  const out = validateSyncConfig({
    baseUrl: 'https://dav.jianguoyun.com/dav',
    username: 'u',
    password: 'top-secret',
    remoteDir: '/p',
  });
  const summary = redactSyncConfig(out.config);
  const text = JSON.stringify(summary);
  assert.ok(!text.includes('top-secret'), '摘要里不能出现密码原文');
  assert.equal(summary.hasPassword, true);
  assert.deepEqual(redactSyncConfig(null), { configured: false });
});

test('远端目录缺省与非法输入', () => {
  assert.equal(normalizeRemoteDir(''), '/dsh-prompt-palette');
  assert.equal(normalizeRemoteDir('/'), '/');
  assert.equal(normalizeRemoteDir('/a/b/'), '/a/b');
  assert.equal(normalizeRemoteDir('../etc'), null);
});

test('远端库检查：坏 JSON、缺 entries、缺 rev 都被拒绝', () => {
  assert.equal(inspectRemoteLibrary('not json').code, 'bad-json');
  assert.equal(inspectRemoteLibrary('{"rev":1}').code, 'bad-shape');
  assert.equal(inspectRemoteLibrary('{"entries":[]}').code, 'bad-rev');
  const ok = inspectRemoteLibrary('{"schemaVersion":1,"rev":3,"entries":[{},{}]}');
  assert.deepEqual(ok, { ok: true, rev: 3, entries: 2 });
});

test('冲突副本文件名可排序且带时间戳', () => {
  const name = conflictFileName(new Date(2026, 11, 3, 9, 5, 7));
  assert.equal(name, 'library.conflict-20261203090507.json');
});
