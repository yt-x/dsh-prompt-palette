import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import http from 'node:http';

import { WebDavClient, WebDavError } from '../lib/webdav.js';

/* 一个只实现同步所需方法的本地假 WebDAV 服务 */
const state = {
  files: new Map(), // path -> { text, etag, mtime }
  seq: 0,
  requests: [],
  putIfMatch: [],
  looseIfMatch: false,
  password: 'app-pass',
};

function nextEtag() {
  state.seq += 1;
  return `etag-${state.seq}`;
}

let server;
let baseUrl;

before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    state.requests.push(`${req.method} ${url.pathname}`);

    const expected = `Basic ${Buffer.from(`me@example.com:${state.password}`).toString('base64')}`;
    if (req.headers.authorization !== expected) {
      res.statusCode = 401;
      res.setHeader('www-authenticate', 'Basic realm="fake"');
      res.end('unauthorized');
      return;
    }

    const file = state.files.get(url.pathname);

    if (req.method === 'PROPFIND') {
      if (!file) {
        // 真实 WebDAV（坚果云）在上级目录不存在时对 PROPFIND 返回 409
        res.statusCode = url.pathname.includes('/missing-parent/') ? 409 : 404;
        res.end();
        return;
      }
      res.statusCode = 207;
      res.setHeader('content-type', 'application/xml; charset=utf-8');
      res.end(`<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:"><d:response><d:propstat><d:prop>
<d:getetag>"${file.etag}"</d:getetag>
<d:getcontentlength>${Buffer.byteLength(file.text)}</d:getcontentlength>
<d:getlastmodified>${new Date(file.mtime).toUTCString()}</d:getlastmodified>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`);
      return;
    }

    if (req.method === 'GET') {
      if (!file) {
        res.statusCode = 404;
        res.end();
        return;
      }
      res.statusCode = 200;
      res.setHeader('etag', `"${file.etag}"`);
      res.end(file.text);
      return;
    }

    if (req.method === 'PUT') {
      state.putIfMatch.push(req.headers['if-match'] ?? null);
      const ifMatch = (req.headers['if-match'] ?? '').replace(/^W\//, '').replace(/"/g, '');
      if (!state.looseIfMatch && ifMatch && (!file || ifMatch !== file.etag)) {
        res.statusCode = 412;
        res.end('precondition failed');
        return;
      }
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        const etag = nextEtag();
        state.files.set(url.pathname, { text: Buffer.concat(chunks).toString('utf8'), etag, mtime: Date.now() });
        res.statusCode = file ? 204 : 201;
        res.setHeader('etag', `"${etag}"`);
        res.end();
      });
      return;
    }

    if (req.method === 'MKCOL') {
      res.statusCode = url.pathname.includes('/exists') ? 405 : 201;
      res.end();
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

function client(overrides = {}) {
  return new WebDavClient({
    baseUrl,
    username: 'me@example.com',
    password: 'app-pass',
    remoteDir: '/palette',
    ...overrides,
  });
}

test('stat：文件不存在返回 exists=false，不抛错', async () => {
  const out = await client().stat('library.json');
  assert.equal(out.exists, false);
});

test('put → stat → get 往返，ETag 可读', async () => {
  const c = client();
  const fileName = 'library.json';
  const put = await c.put(fileName, '{"rev":3,"entries":[]}', {});
  assert.ok(put.etag, '上传后应拿到 ETag');

  const stat = await c.stat(fileName);
  assert.equal(stat.exists, true);
  assert.equal(stat.etag, put.etag);
  assert.equal(stat.bytes, Buffer.byteLength('{"rev":3,"entries":[]}'));

  const got = await c.get(fileName);
  assert.equal(got.text, '{"rev":3,"entries":[]}');
});

test('put 带过期 If-Match 返回 412，映射为 precondition-failed', async () => {
  const c = client();
  const fileName = 'library.json';
  await c.put(fileName, '{"rev":4,"entries":[]}', {});
  await assert.rejects(
    () => c.put(fileName, '{"rev":5,"entries":[]}', { ifMatch: 'stale-etag' }),
    (error) => error instanceof WebDavError && error.code === 'precondition-failed' && error.status === 412,
  );
});

test('密码错误映射为 unauthorized', async () => {
  await assert.rejects(
    () => client({ password: 'wrong' }).stat('library.json'),
    (error) => error instanceof WebDavError && error.code === 'unauthorized' && error.status === 401,
  );
});

test('get 不存在的文件映射为 not-found', async () => {
  await assert.rejects(
    () => client().get('dsh-prompt-palette/missing.json'),
    (error) => error instanceof WebDavError && error.code === 'not-found',
  );
});

test('ensureDir 逐级 MKCOL，已存在目录不报错', async () => {
  const c = client({ remoteDir: '/palette/exists' });
  await c.ensureDir();
  assert.ok(state.requests.includes('MKCOL /palette'));
  assert.ok(state.requests.includes('MKCOL /palette/exists'));
});

test('同步只碰目标库文件，不请求锁文件', async () => {
  state.requests.length = 0;
  const c = client();
  await c.stat('library.json');
  await c.get('library.json');
  await c.put('library.json', '{"rev":6,"entries":[]}', {});
  assert.ok(state.requests.length >= 3);
  assert.ok(!state.requests.some((line) => line.includes('library.lock')), '不得请求 library.lock');
});

test('中文与空格的远端目录会被逐段编码', async () => {
  const c = client({ remoteDir: '/我的坚果云/Prompt 库' });
  state.requests.length = 0;
  await c.put('library.json', '{"rev":9,"entries":[]}', {});
  const encoded = state.requests.find((line) => line.startsWith('PUT '));
  assert.ok(encoded, '应发出 PUT 请求');
  assert.match(encoded, /%E6%88%91%E7%9A%84%E5%9D%9A%E6%9E%9C%E4%BA%91/, '中文目录应被百分号编码');
  assert.match(encoded, /Prompt%20%E5%BA%93/, '空格应编码为 %20');
});

test('上级目录不存在（409）按“不存在”处理，不当作错误', async () => {
  const out = await client({ remoteDir: '/missing-parent' }).stat('library.json');
  assert.equal(out.exists, false);
});

test('裸 ETag 原样回传，不补引号；带引号的保持带引号', async () => {
  const c = client();
  state.putIfMatch.length = 0;
  state.looseIfMatch = true;
  await c.put('dsh-prompt-palette/library.json', '{"rev":1,"entries":[]}', { ifMatch: 'bareEtag123' });
  await c.put('dsh-prompt-palette/library.json', '{"rev":2,"entries":[]}', { ifMatch: '"quotedEtag456"' });
  await c.put('dsh-prompt-palette/library.json', '{"rev":3,"entries":[]}', { ifMatch: 'W/"weakEtag789"' });
  assert.deepEqual(state.putIfMatch, ['bareEtag123', '"quotedEtag456"', '"weakEtag789"']);
  state.looseIfMatch = false;
});
