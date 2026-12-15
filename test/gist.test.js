import assert from 'node:assert/strict';
import { test, before, after, beforeEach } from 'node:test';
import http from 'node:http';

import { GistClient } from '../lib/gist.js';
import { WebDavError } from '../lib/webdav.js';
import { validateSyncConfig, redactSyncConfig } from '../lib/sync.js';

const state = {
  gists: new Map(),
  seq: 0,
  requests: [],
  rejectToken: null,
  truncate: false,
};

function nextEtag() {
  state.seq += 1;
  return `g${state.seq}`;
}

let server;
let apiBase;

before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    state.requests.push(`${req.method} ${url.pathname}`);

    if (state.rejectToken && req.headers.authorization !== `Bearer ${state.rejectToken}`) {
      res.statusCode = 401;
      res.end('{"message":"Bad credentials"}');
      return;
    }

    const fileOf = (gist) => gist.files['library.json'];

    if (req.method === 'GET' && url.pathname.startsWith('/gists/')) {
      const id = url.pathname.split('/').pop();
      const gist = state.gists.get(id);
      if (!gist) {
        res.statusCode = 404;
        res.end('{"message":"Not Found"}');
        return;
      }
      const etag = `W/"${gist.etag}"`;
      if (req.headers['if-none-match'] === etag) {
        res.statusCode = 304;
        res.end();
        return;
      }
      const file = fileOf(gist);
      res.statusCode = 200;
      res.setHeader('etag', etag);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({
        id,
        files: {
          'library.json': {
            size: file.content.length,
            truncated: state.truncate,
            content: state.truncate ? '' : file.content,
            raw_url: state.truncate ? `${apiBase}/raw/${id}` : undefined,
          },
        },
      }));
      return;
    }

    if (req.method === 'GET' && url.pathname.startsWith('/raw/')) {
      const id = url.pathname.split('/').pop();
      res.statusCode = 200;
      res.end(fileOf(state.gists.get(id)).content);
      return;
    }

    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
      if (req.method === 'POST' && url.pathname === '/gists') {
        const id = `gist${state.gists.size + 1}`;
        const content = body.files['library.json'].content;
        state.gists.set(id, { etag: nextEtag(), files: { 'library.json': { content } } });
        res.statusCode = 201;
        res.setHeader('etag', `W/"${state.gists.get(id).etag}"`);
        res.end(JSON.stringify({ id }));
        return;
      }
      if (req.method === 'PATCH' && url.pathname.startsWith('/gists/')) {
        const id = url.pathname.split('/').pop();
        const gist = state.gists.get(id);
        if (!gist) {
          res.statusCode = 404;
          res.end('{"message":"Not Found"}');
          return;
        }
        gist.files['library.json'].content = body.files['library.json'].content;
        gist.etag = nextEtag();
        res.statusCode = 200;
        res.setHeader('etag', `W/"${gist.etag}"`);
        res.end(JSON.stringify({ id }));
        return;
      }
      res.statusCode = 501;
      res.end();
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  apiBase = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  state.gists.clear();
  state.requests.length = 0;
  state.rejectToken = null;
  state.truncate = false;
});

function client(overrides = {}) {
  return new GistClient({ token: 'ghp_testtoken0123456789', apiBase, ...overrides });
}

test('未绑定 Gist 时 stat 直接返回不存在，不发请求', async () => {
  const out = await client().stat();
  assert.equal(out.exists, false);
  assert.equal(state.requests.length, 0);
});

test('首次上传会创建私有 Gist 并返回 remoteRef', async () => {
  const c = client();
  const put = await c.put('{"rev":3,"entries":[]}', {});
  assert.ok(put.remoteRef, '应返回新建的 Gist ID');
  assert.equal(c.gistId, put.remoteRef);
  assert.equal(JSON.parse(state.gists.get(put.remoteRef).files['library.json'].content).rev, 3);
});

test('get 能读回内容与 etag；truncated 时走 raw_url', async () => {
  const c = client();
  const put = await c.put('{"rev":4,"entries":[]}', {});
  const got = await c.get();
  assert.equal(got.text, '{"rev":4,"entries":[]}');
  assert.ok(got.etag);

  state.truncate = true;
  const raw = await c.get();
  assert.equal(raw.text, '{"rev":4,"entries":[]}', '截断时必须回落到 raw_url');
  assert.ok(put.remoteRef);
});

test('ETag 过期时上传被判定为 precondition-failed', async () => {
  const c = client();
  const put = await c.put('{"rev":5,"entries":[]}', {});
  await assert.rejects(
    () => c.put('{"rev":6,"entries":[]}', { ifMatch: 'stale-etag' }),
    (error) => error instanceof WebDavError && error.code === 'precondition-failed',
  );
  assert.ok(put.remoteRef);
});

test('Token 无效映射为 unauthorized', async () => {
  state.rejectToken = 'Bearer other-token';
  await assert.rejects(
    () => client({ gistId: 'abc123def456' }).stat(),
    (error) => error instanceof WebDavError && error.code === 'unauthorized',
  );
});

test('Gist 被删除后读取映射为 not-found', async () => {
  const c = client({ gistId: 'missing123' });
  await assert.rejects(() => c.get(), (error) => error instanceof WebDavError && error.code === 'not-found');
});

test('Gist 配置校验：缺 Token、格式错误、合法输入', () => {
  assert.equal(validateSyncConfig({ backend: 'gist' }).code, 'missing-token');
  assert.equal(validateSyncConfig({ backend: 'gist', token: 'short' }).code, 'invalid-token');
  const ok = validateSyncConfig({ backend: 'gist', token: 'ghp_abcdefghijklmnopqrstuvwx' });
  assert.equal(ok.ok, true);
  assert.equal(ok.config.backend, 'gist');
  assert.equal(ok.config.gistId, null);
  assert.equal(ok.config.remoteFile, 'library.json');
});

test('Gist 配置摘要不含 Token', () => {
  const ok = validateSyncConfig({ backend: 'gist', token: 'ghp_abcdefghijklmnopqrstuvwx', gistId: 'abc123def456' });
  const text = JSON.stringify(redactSyncConfig(ok.config));
  assert.ok(!text.includes('ghp_abcdefghijklmnopqrstuvwx'), '摘要里不能出现 Token');
  assert.equal(redactSyncConfig(ok.config).hasToken, true);
  assert.equal(redactSyncConfig(ok.config).gistId, 'abc123def456');
});

test('原始弱 ETag 能通过预检，写入不误判冲突', async () => {
  const c = client();
  const first = await c.put('{"rev":1,"entries":[]}', {});
  assert.match(first.etagRaw, /^W\//, 'GitHub 返回的是弱 ETag');

  const second = await c.put('{"rev":2,"entries":[]}', { ifMatch: first.etagRaw });
  const content = state.gists.get(c.gistId).files['library.json'].content;
  assert.equal(JSON.parse(content).rev, 2, '带原始弱 ETag 时应正常写入');
  assert.ok(second.etagRaw);
});
