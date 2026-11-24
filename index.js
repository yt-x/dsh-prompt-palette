/**
 * Prompt Palette — Host 半区。
 *
 * 负责两件事：
 * 1. 把 Prompt 库落到 DSH_HOME/storages/prompt-palette/library.json（同一 DSH_HOME 下所有 Profile 共享）；
 * 2. 通过宿主 webServer 暴露同源 HTTP 接口，供 client 半区读写。
 *
 * 并发策略（首版单写入方）：进程启动时用 library.lock 抢占写权；抢占失败说明
 * 另一个 DSH 进程正在写入，本进程进入只读模式并明确拒绝写入，而不是静默覆盖。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyCommand, emptyLibrary, exportPayload, sanitizeLoadedLibrary } from './lib/model.js';

export const inject = ['webServer'];

const API_PREFIX = '/__prompt-palette/api';
const MAX_BODY = 8 * 1024 * 1024;

function resolveDshHome() {
  const fromEnv = process.env.DSH_HOME;
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv.trim();
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'dsh-desktop', 'harness');
}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

class LibraryStore {
  constructor(logger) {
    this.dir = path.join(resolveDshHome(), 'storages', 'prompt-palette');
    this.file = path.join(this.dir, 'library.json');
    this.lockFile = path.join(this.dir, 'library.lock');
    this.logger = logger;
    this.library = emptyLibrary();
    this.readonly = false;
    this.reason = null;
    this.lockFd = null;
    this.loadError = null;
  }

  open() {
    fs.mkdirSync(this.dir, { recursive: true });
    this.#acquireLock();
    this.#reload();
  }

  #acquireLock() {
    const body = JSON.stringify({ pid: process.pid, at: new Date().toISOString() });
    try {
      this.lockFd = fs.openSync(this.lockFile, 'wx');
      fs.writeFileSync(this.lockFd, body);
      return;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    let holder = null;
    try {
      holder = JSON.parse(fs.readFileSync(this.lockFile, 'utf8'));
    } catch {
      holder = null;
    }
    const pid = Number(holder?.pid);
    if (pid !== process.pid && isAlive(pid)) {
      this.readonly = true;
      this.reason = `另一个 DSH 进程（pid ${pid}）正在写入这个 Prompt 库`;
      return;
    }
    try {
      fs.unlinkSync(this.lockFile);
    } catch {
      /* 残留锁已经消失，继续尝试 */
    }
    try {
      this.lockFd = fs.openSync(this.lockFile, 'wx');
      fs.writeFileSync(this.lockFd, body);
    } catch (error) {
      this.readonly = true;
      this.reason = `无法获取写锁：${error.code || error.message}`;
    }
  }

  #reload() {
    if (!fs.existsSync(this.file)) {
      this.library = emptyLibrary();
      return;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.library = sanitizeLoadedLibrary(raw);
      this.loadError = null;
    } catch (error) {
      this.loadError = error.message;
      this.library = emptyLibrary();
      this.readonly = true;
      this.reason = `库文件无法读取，已进入只读保护：${error.message}`;
    }
  }

  #persist(library) {
    const tmp = `${this.file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, `${JSON.stringify(library, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, this.file);
  }

  snapshot() {
    return {
      readonly: this.readonly,
      reason: this.reason,
      loadError: this.loadError,
      rev: this.library.rev,
      updatedAt: this.library.updatedAt,
      entries: this.library.entries,
    };
  }

  run(command) {
    if (this.readonly) {
      const error = new Error(this.reason || '当前为只读模式');
      error.code = 'readonly';
      throw error;
    }
    const { library, result } = applyCommand(this.library, command, new Date().toISOString());
    this.#persist(library);
    this.library = library;
    return { rev: library.rev, result };
  }

  dispose() {
    if (this.lockFd !== null) {
      try {
        fs.closeSync(this.lockFd);
      } catch {
        /* 已关闭 */
      }
      this.lockFd = null;
      try {
        fs.unlinkSync(this.lockFile);
      } catch {
        /* 已被其它进程清理 */
      }
    }
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('请求体过大'), { code: 'too-large' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(body);
}

export function apply(ctx) {
  const logger = ctx.logger ?? console;
  const store = new LibraryStore(logger);
  ctx.effect(() => {
    store.open();
    return () => store.dispose();
  }, 'prompt-palette: library store');

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    handler: async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const route = url.pathname.slice(API_PREFIX.length) || '/';
      try {
        // 只接受同源页面发起的请求：浏览器跨站请求会带 Origin，直接拒绝，避免任意网页改写本地库。
        const origin = req.headers?.origin;
        if (origin) {
          let originHost = '';
          try {
            originHost = new URL(origin).host;
          } catch {
            originHost = '';
          }
          if (!originHost || originHost !== req.headers?.host) {
            sendJson(res, 403, { ok: false, code: 'forbidden-origin', message: '仅允许同源页面访问' });
            return;
          }
        }
        if (req.method === 'GET' && route === '/state') {
          sendJson(res, 200, { ok: true, ...store.snapshot() });
          return;
        }
        if (req.method === 'GET' && route === '/export') {
          const payload = exportPayload(store.library);
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json; charset=utf-8');
          res.setHeader('content-disposition', `attachment; filename="prompt-palette-${Date.now()}.json"`);
          res.end(JSON.stringify(payload, null, 2));
          return;
        }
        if (req.method === 'POST' && route === '/command') {
          const contentType = String(req.headers?.['content-type'] ?? '');
          if (!contentType.toLowerCase().startsWith('application/json')) {
            sendJson(res, 415, { ok: false, code: 'unsupported-media-type', message: '请求体必须是 application/json' });
            return;
          }
          const text = await readBody(req);
          let parsed;
          try {
            parsed = JSON.parse(text || '{}');
          } catch {
            sendJson(res, 400, { ok: false, code: 'bad-json', message: '请求体不是合法 JSON' });
            return;
          }
          const command = parsed?.command;
          if (parsed?.baseRev !== undefined && parsed.baseRev !== store.snapshot().rev) {
            sendJson(res, 409, { ok: false, code: 'conflict', message: '库已被其它操作修改，请刷新后重试', rev: store.snapshot().rev });
            return;
          }
          try {
            const out = store.run(command);
            sendJson(res, 200, { ok: true, ...out });
          } catch (error) {
            const status = error.code === 'readonly' ? 409 : 400;
            sendJson(res, status, { ok: false, code: error.code || 'command-failed', message: error.message });
          }
          return;
        }
        sendJson(res, 404, { ok: false, code: 'not-found', message: `未知接口：${route}` });
      } catch (error) {
        logger.error?.('[prompt-palette] request failed', error);
        if (!res.headersSent) sendJson(res, 500, { ok: false, code: 'internal', message: error.message });
        else res.end();
      }
    },
  }), 'prompt-palette: http routes');
}

// 供测试与多 Profile 校验直接复用存储实现。
export { LibraryStore };
