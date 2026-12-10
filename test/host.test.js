import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-host-'));
process.env.DSH_HOME = home;

const { apply } = await import('../index.js');

function boot() {
  const routes = [];
  const disposers = [];
  const ctx = {
    logger: { error() {}, warn() {}, info() {} },
    effect(fn) {
      const disposer = fn();
      if (typeof disposer === 'function') disposers.push(disposer);
      return disposer;
    },
    webServer: {
      register(spec) {
        routes.push(spec);
        return () => {};
      },
    },
  };
  apply(ctx);
  return { routes, disposers };
}

function request(route, method, pathname, payload) {
  const body = payload === undefined ? '' : JSON.stringify(payload);
  const req = new EventEmitter();
  req.method = method;
  req.url = pathname;
  req.headers = { 'content-type': 'application/json' };
  const response = {
    statusCode: 200,
    headers: {},
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = value;
    },
    end(text) {
      this.body = text;
      resolveResult(this);
    },
  };
  let resolveResult;
  const done = new Promise((resolve) => {
    resolveResult = (res) => resolve({ status: res.statusCode, json: res.body ? JSON.parse(res.body) : null });
  });
  const promise = route.handler(req, response);
  process.nextTick(() => {
    if (body) req.emit('data', Buffer.from(body));
    req.emit('end');
  });
  return Promise.all([promise, done]).then(([, result]) => result);
}

test('GET /state 返回空库，库文件按 DSH_HOME 定位', async () => {
  const { routes, disposers } = boot();
  const api = routes[0];
  assert.equal(api.kind, 'prefix');
  assert.equal(api.path, '/__prompt-palette/api');
  const state = await request(api, 'GET', '/__prompt-palette/api/state');
  assert.equal(state.status, 200);
  assert.equal(state.json.ok, true);
  assert.deepEqual(state.json.entries, []);
  assert.equal(state.json.readonly, false);
  const file = path.join(home, 'storages', 'prompt-palette', 'library.json');
  assert.equal(fs.existsSync(file), false);
  const created = await request(api, 'POST', '/__prompt-palette/api/command', {
    command: { type: 'createEntry', entry: { title: '第一性原理', body: '从基本事实出发' } },
  });
  assert.equal(created.status, 200);
  assert.equal(created.json.rev, 1);
  assert.ok(fs.existsSync(file));
  const reloaded = await request(api, 'GET', '/__prompt-palette/api/state');
  assert.equal(reloaded.json.entries.length, 1);
  assert.equal(reloaded.json.entries[0].title, '第一性原理');
  const conflict = await request(api, 'POST', '/__prompt-palette/api/command', {
    baseRev: 0,
    command: { type: 'recordUsage', entryId: reloaded.json.entries[0].id },
  });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.json.code, 'conflict');
  const exported = await request(api, 'GET', '/__prompt-palette/api/export');
  assert.equal(exported.status, 200);
  assert.equal(exported.json.schemaVersion, 1);
  assert.equal(exported.json.entries.length, 1);
  disposers.forEach((fn) => fn());
  assert.equal(fs.existsSync(path.join(home, 'storages', 'prompt-palette', 'library.lock')), false);
});

test('损坏的库文件进入只读保护而不是被覆盖', async () => {
  const dir = path.join(home, 'storages', 'prompt-palette');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'library.json'), '{ not json', 'utf8');
  const { routes, disposers } = boot();
  const api = routes[0];
  const state = await request(api, 'GET', '/__prompt-palette/api/state');
  assert.equal(state.json.ok, true);
  assert.equal(state.json.readonly, true);
  assert.match(state.json.reason, /只读/);
  const blocked = await request(api, 'POST', '/__prompt-palette/api/command', {
    command: { type: 'createEntry', entry: { title: 'X', body: 'Y' } },
  });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.json.code, 'readonly');
  assert.equal(fs.readFileSync(path.join(dir, 'library.json'), 'utf8'), '{ not json');
  disposers.forEach((fn) => fn());
});

test('同步配置：保存后读回不含密码，未配置时拒绝执行', async () => {
  const { routes, disposers } = boot();
  const api = routes[0];

  const empty = await request(api, 'POST', '/__prompt-palette/api/sync/run', {});
  assert.equal(empty.status, 400);
  assert.equal(empty.json.code, 'not-configured');

  const saved = await request(api, 'POST', '/__prompt-palette/api/sync/config', {
    baseUrl: 'https://dav.jianguoyun.com/dav/',
    username: 'me@example.com',
    password: 'super-secret-app-pass',
    remoteDir: '/dsh/palette',
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.configured, true);
  assert.equal(saved.json.hasPassword, true);
  assert.ok(!JSON.stringify(saved.json).includes('super-secret-app-pass'), '响应里不能出现密码');

  const status = await request(api, 'GET', '/__prompt-palette/api/sync');
  assert.equal(status.json.configured, true);
  assert.equal(status.json.remoteDir, '/dsh/palette');
  assert.ok(!JSON.stringify(status.json).includes('super-secret-app-pass'));

  const onDisk = JSON.parse(fs.readFileSync(path.join(home, 'storages', 'prompt-palette', 'sync.json'), 'utf8'));
  assert.equal(onDisk.password, 'super-secret-app-pass', '密码只保存在本机配置文件中');
  await request(api, 'POST', '/__prompt-palette/api/command', {
    command: { type: 'createEntry', entry: { title: '同步测试', body: '正文' } },
  });
  const libraryText = fs.readFileSync(path.join(home, 'storages', 'prompt-palette', 'library.json'), 'utf8');
  assert.ok(!libraryText.includes('super-secret-app-pass'), '库文件里不得出现密码');
  const exported = await request(api, 'GET', '/__prompt-palette/api/export');
  assert.ok(!JSON.stringify(exported.json).includes('super-secret-app-pass'), '导出内容不得包含密码');
  disposers.forEach((fn) => fn());
});

test('同步配置：非法地址被拒绝', async () => {
  const { routes, disposers } = boot();
  const api = routes[0];
  const bad = await request(api, 'POST', '/__prompt-palette/api/sync/config', {
    baseUrl: 'ftp://example.com/dav',
    username: 'u',
    password: 'p',
  });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.code, 'invalid-url');
  disposers.forEach((fn) => fn());
});

test('Gist 同步配置：Token 留空沿用已存值，响应与库文件都不含 Token', async () => {
  const { routes, disposers } = boot();
  const api = routes[0];
  const token = 'ghp_testtoken0123456789abcdef';

  const first = await request(api, 'POST', '/__prompt-palette/api/sync/config', { backend: 'gist', token });
  assert.equal(first.status, 200);
  assert.equal(first.json.backend, 'gist');
  assert.equal(first.json.hasToken, true);
  assert.ok(!JSON.stringify(first.json).includes(token), '响应里不能出现 Token');

  const second = await request(api, 'POST', '/__prompt-palette/api/sync/config', { backend: 'gist', token: '' });
  assert.equal(second.status, 200);
  assert.equal(second.json.hasToken, true, '留空应沿用已保存的 Token');

  const onDisk = JSON.parse(fs.readFileSync(path.join(home, 'storages', 'prompt-palette', 'sync.json'), 'utf8'));
  assert.equal(onDisk.token, token);
  const libraryText = fs.readFileSync(path.join(home, 'storages', 'prompt-palette', 'library.json'), 'utf8');
  assert.ok(!libraryText.includes(token), '库文件里不得出现 Token');
  disposers.forEach((fn) => fn());
});

test('Gist 配置缺 Token 时返回 missing-token', async () => {
  const syncFile = path.join(home, 'storages', 'prompt-palette', 'sync.json');
  if (fs.existsSync(syncFile)) fs.unlinkSync(syncFile);
  const { routes, disposers } = boot();
  const api = routes[0];
  const bad = await request(api, 'POST', '/__prompt-palette/api/sync/config', { backend: 'gist', token: '' });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.code, 'missing-token');
  disposers.forEach((fn) => fn());
});
