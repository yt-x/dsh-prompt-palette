import assert from 'node:assert/strict';
import { test, before, after, beforeEach } from 'node:test';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { LibraryStore } from '../index.js';
import { WebDavClient } from '../lib/webdav.js';
import { performSync, resolveSyncConflict } from '../lib/sync-run.js';

const remote = { files: new Map(), seq: 0, forceConflictOnPut: false };
let server;
let baseUrl;
let workdir;

const FILE = '/palette/library.json';

function etag() {
  remote.seq += 1;
  return `e${remote.seq}`;
}

before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'MKCOL') { res.statusCode = 201; res.end(); return; }
    const file = remote.files.get(url.pathname);
    if (req.method === 'PROPFIND') {
      if (!file) { res.statusCode = 404; res.end(); return; }
      res.statusCode = 207;
      res.end(`<d:multistatus xmlns:d="DAV:"><d:response><d:propstat><d:prop><d:getetag>"${file.etag}"</d:getetag><d:getcontentlength>${Buffer.byteLength(file.text)}</d:getcontentlength></d:prop></d:propstat></d:response></d:multistatus>`);
      return;
    }
    if (req.method === 'GET') {
      if (!file) { res.statusCode = 404; res.end(); return; }
      res.setHeader('etag', `"${file.etag}"`);
      res.end(file.text);
      return;
    }
    if (req.method === 'PUT') {
      if (remote.forceConflictOnPut) { res.statusCode = 412; res.end(); return; }
      const ifMatch = (req.headers['if-match'] ?? '').replace(/"/g, '');
      if (ifMatch && (!file || ifMatch !== file.etag)) { res.statusCode = 412; res.end(); return; }
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const next = etag();
        remote.files.set(url.pathname, { text: Buffer.concat(chunks).toString('utf8'), etag: next });
        res.statusCode = 204;
        res.setHeader('etag', `"${next}"`);
        res.end();
      });
      return;
    }
    res.statusCode = 501;
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  remote.files.clear();
  remote.forceConflictOnPut = false;
  workdir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-sync-'));
  process.env.DSH_HOME = workdir;
});

function makeStore(rev, entries = []) {
  const dir = path.join(workdir, 'storages', 'prompt-palette');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'library.json'), JSON.stringify({ schemaVersion: 1, rev, updatedAt: new Date().toISOString(), entries }));
  const store = new LibraryStore(console);
  store.open();
  return store;
}

function client() {
  return new WebDavClient({ baseUrl, username: 'u', password: 'p', remoteDir: '/palette' });
}

test('首次同步：本地有库、远端为空 → 上传，远端可读回来', async () => {
  const store = makeStore(7, [{ id: 'e1' }]);
  const out = await performSync({ store, config: { baseRev: null }, client: client() });
  store.dispose();

  assert.equal(out.action, 'push');
  assert.equal(out.baseRev, 7);
  const sent = JSON.parse(remote.files.get(FILE).text);
  assert.equal(sent.rev, 7);
  assert.equal(sent.entries.length, 1);
});

test('首次同步：本地为空、远端有库 → 下载并保留远端内容', async () => {
  remote.files.set(FILE, { text: JSON.stringify({ schemaVersion: 1, rev: 5, updatedAt: 'x', entries: [{ id: 'r1' }] }), etag: 'r1' });
  const store = makeStore(0, []);
  const out = await performSync({ store, config: { baseRev: null }, client: client() });
  const rev = store.snapshot().rev;
  const entries = store.snapshot().entries;
  store.dispose();

  assert.equal(out.action, 'pull');
  assert.equal(rev, 5);
  assert.equal(entries[0].id, 'r1');
});

test('两侧都前进 → 冲突，本地库不变并留下副本', async () => {
  remote.files.set(FILE, { text: JSON.stringify({ schemaVersion: 1, rev: 9, updatedAt: 'x', entries: [{ id: 'remote' }] }), etag: 'r9' });
  const store = makeStore(8, [{ id: 'local' }]);
  const out = await performSync({ store, config: { baseRev: 6 }, client: client() });
  const snapshot = store.snapshot();
  store.dispose();

  assert.equal(out.action, 'conflict');
  assert.equal(snapshot.rev, 8, '冲突时不得改动本地库');
  assert.equal(snapshot.entries[0].id, 'local');
  assert.ok(out.conflictFile.startsWith('library.conflict-'));
  assert.ok(fs.existsSync(path.join(workdir, 'storages', 'prompt-palette', out.conflictFile)));
});

test('远端内容损坏 → 拒绝替换，本地库保持原样', async () => {
  remote.files.set(FILE, { text: '{ this is not json', etag: 'bad' });
  const store = makeStore(3, [{ id: 'keep' }]);
  const out = await performSync({ store, config: { baseRev: null }, client: client() });
  const snapshot = store.snapshot();
  store.dispose();

  assert.equal(out.action, 'error');
  assert.equal(out.code, 'bad-json');
  assert.equal(snapshot.rev, 3);
  assert.equal(snapshot.entries[0].id, 'keep');
});

test('上传时远端已被改（412）→ 判定冲突而不是覆盖', async () => {
  remote.files.set(FILE, { text: JSON.stringify({ schemaVersion: 1, rev: 4, updatedAt: 'x', entries: [] }), etag: 'stale' });
  const store = makeStore(6, [{ id: 'mine' }]);
  // 读 ETag 之后远端被别的设备改写：条件写失败，必须停下而不是覆盖
  remote.forceConflictOnPut = true;
  const out = await performSync({ store, config: { baseRev: 4 }, client: client() });
  store.dispose();

  assert.equal(out.action, 'conflict');
  assert.match(out.message, /远端已被修改/);
});

test('两侧一致 → 不请求上传', async () => {
  remote.files.set(FILE, { text: JSON.stringify({ schemaVersion: 1, rev: 5, updatedAt: 'x', entries: [] }), etag: 'same' });
  const store = makeStore(5, []);
  const out = await performSync({ store, config: { baseRev: 5 }, client: client() });
  store.dispose();

  assert.equal(out.action, 'in-sync');
  assert.equal(remote.files.get(FILE).etag, 'same', '一致时不应重写远端');
});

test('Gist 首次上传后把新建的 Gist ID 回写给配置', async () => {
  const storeStub = {
    snapshot: () => ({ rev: 2 }),
    rawText: () => '{"rev":2,"entries":[]}',
  };
  const clientStub = {
    stat: async () => ({ exists: false, etag: null }),
    ensureDir: async () => {},
    put: async () => ({ etag: 'e1', remoteRef: 'gist99' }),
  };
  const out = await performSync({ store: storeStub, config: { backend: 'gist', baseRev: null }, client: clientStub });
  assert.equal(out.action, 'push');
  assert.equal(out.configPatch.gistId, 'gist99', '没有 gistId 时必须回写新建的 Gist');
});

test('冲突解决：保留本地 → 用本地覆盖远端', async () => {
  remote.files.set(FILE, { text: JSON.stringify({ schemaVersion: 1, rev: 9, updatedAt: 'x', entries: [{ id: 'remote' }] }), etag: 'r9' });
  const store = makeStore(8, [{ id: 'local' }]);
  const out = await resolveSyncConflict({ store, config: { baseRev: 6 }, client: client(), choice: 'local' });
  store.dispose();

  assert.equal(out.action, 'push');
  const sent = JSON.parse(remote.files.get(FILE).text);
  assert.equal(sent.rev, 8);
  assert.equal(sent.entries[0].id, 'local');
});

test('冲突解决：保留远端 → 覆盖本地并备份旧库', async () => {
  remote.files.set(FILE, { text: JSON.stringify({ schemaVersion: 1, rev: 9, updatedAt: 'x', entries: [{ id: 'remote' }] }), etag: 'r9' });
  const store = makeStore(8, [{ id: 'local' }]);
  const out = await resolveSyncConflict({ store, config: { baseRev: 6 }, client: client(), choice: 'remote' });
  const snapshot = store.snapshot();
  store.dispose();

  assert.equal(out.action, 'pull');
  assert.equal(snapshot.rev, 9);
  assert.equal(snapshot.entries[0].id, 'remote');
  const dir = path.join(workdir, 'storages', 'prompt-palette');
  const backups = fs.readdirSync(dir).filter((name) => name.startsWith('library.before-pull-'));
  assert.equal(backups.length, 1, '覆盖本地前应留备份');
});
