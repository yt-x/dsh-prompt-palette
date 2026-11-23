import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-host-guard-'));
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
    webServer: { register(spec) { routes.push(spec); return () => {}; } },
  };
  apply(ctx);
  return { routes, disposers };
}

function request(route, method, pathname, payload, extraHeaders = {}) {
  const body = payload === undefined ? '' : JSON.stringify(payload);
  const req = new EventEmitter();
  req.method = method;
  req.url = pathname;
  req.headers = { 'content-type': 'application/json', ...extraHeaders };
  const response = {
    statusCode: 200,
    headers: {},
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    end(text) { this.body = text; this.resolve({ status: this.statusCode, json: text ? JSON.parse(text) : null }); },
  };
  const done = new Promise((resolve) => { response.resolve = resolve; });
  const promise = route.handler(req, response);
  process.nextTick(() => {
    if (body) req.emit('data', Buffer.from(body));
    req.emit('end');
  });
  return Promise.all([promise, done]).then(([, result]) => result);
}

test('跨站 Origin 与非 JSON 请求体被拒绝', async () => {
  const { routes, disposers } = boot();
  const api = routes[0];
  const crossSite = await request(api, 'POST', '/__prompt-palette/api/command', {
    command: { type: 'createEntry', entry: { title: 'X', body: 'Y' } },
  }, { origin: 'https://evil.example', host: '127.0.0.1:2404' });
  assert.equal(crossSite.status, 403);
  assert.equal(crossSite.json.code, 'forbidden-origin');
  const sameOrigin = await request(api, 'GET', '/__prompt-palette/api/state', undefined, { origin: 'http://127.0.0.1:2404', host: '127.0.0.1:2404' });
  assert.equal(sameOrigin.status, 200);
  const plainText = await request(api, 'POST', '/__prompt-palette/api/command', {
    command: { type: 'createEntry', entry: { title: 'X', body: 'Y' } },
  }, { 'content-type': 'text/plain' });
  assert.equal(plainText.status, 415);
  assert.equal(plainText.json.code, 'unsupported-media-type');
  const state = await request(api, 'GET', '/__prompt-palette/api/state');
  assert.equal(state.json.entries.length, 0);
  disposers.forEach((fn) => fn());
});
