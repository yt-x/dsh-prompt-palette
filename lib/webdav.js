/**
 * 最小 WebDAV 客户端：只做同步需要的 stat / get / put / mkcol。
 * 用全局 fetch，兼容 Node 18+ 与 Electron 主进程。
 */

export class WebDavError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.name = 'WebDavError';
    this.code = code;
    this.status = status;
  }
}

function encodeBasic(username, password) {
  const raw = `${username}:${password}`;
  if (typeof Buffer !== 'undefined') return Buffer.from(raw, 'utf8').toString('base64');
  return btoa(unescape(encodeURIComponent(raw)));
}

function pickTag(xml, tag) {
  const re = new RegExp(`<[^>]*${tag}[^>]*>([\\s\\S]*?)</[^>]*${tag}>`, 'i');
  const hit = re.exec(xml);
  return hit ? hit[1].trim() : null;
}

export class WebDavClient {
  constructor({ baseUrl, username, password, remoteDir = '/', timeoutMs = 20000, fetchImpl = globalThis.fetch }) {
    if (typeof fetchImpl !== 'function') throw new WebDavError('no-fetch', '当前环境没有可用的 fetch');
    this.baseUrl = String(baseUrl).replace(/\/+$/, '');
    this.remoteDir = remoteDir;
    this.timeoutMs = timeoutMs;
    this.fetch = fetchImpl;
    this.auth = `Basic ${encodeBasic(username, password)}`;
  }

  /** 逐段编码，允许中文、空格等目录名；baseUrl 保持原样，避免把已编码的 % 二次编码。 */
  #encodePath(value) {
    return String(value)
      .split('/')
      .map((part) => encodeURIComponent(part))
      .join('/');
  }

  urlFor(fileName) {
    const dir = this.remoteDir === '/' ? '' : this.remoteDir;
    return `${this.baseUrl}${this.#encodePath(`${dir}/${fileName}`)}`.replace(/([^:])\/{2,}/g, '$1/');
  }

  async #request(method, url, { body, headers = {} } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetch(url, {
        method,
        body,
        headers: { authorization: this.auth, ...headers },
        signal: controller.signal,
        redirect: 'follow',
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw new WebDavError('timeout', `请求超时（${this.timeoutMs}ms）`);
      throw new WebDavError('network', `无法连接 WebDAV：${error?.message ?? error}`);
    } finally {
      clearTimeout(timer);
    }
  }

  #checkAuth(response) {
    if (response.status === 401 || response.status === 403) {
      throw new WebDavError('unauthorized', 'WebDAV 认证失败，请检查用户名与应用密码', response.status);
    }
  }

  /**
   * 返回 { exists, etag, bytes, lastModified }。
   * 404 视为不存在，不抛错。
   */
  async stat(fileName) {
    const url = this.urlFor(fileName);
    const response = await this.#request('PROPFIND', url, {
      headers: { depth: '0', 'content-type': 'application/xml; charset=utf-8' },
      body: '<?xml version="1.0" encoding="utf-8"?><propfind xmlns="DAV:"><prop><getetag/><getcontentlength/><getlastmodified/></prop></propfind>',
    });
    this.#checkAuth(response);
    // 404 = 文件不存在；409 = 上级目录还不存在，同样按“不存在”处理（首次上传前就是这样）。
    if (response.status === 404 || response.status === 409) {
      return { exists: false, etag: null, etagRaw: null, bytes: 0, lastModified: null };
    }
    if (response.status !== 207 && response.status !== 200) {
      throw new WebDavError('stat-failed', `读取远端状态失败：HTTP ${response.status}`, response.status);
    }
    const xml = await response.text();
    const bytes = Number(pickTag(xml, 'getcontentlength') ?? 0);
    const rawTag = pickTag(xml, 'getetag');
    return {
      exists: true,
      etag: rawTag?.replace(/^W\//, '').replace(/"/g, '') ?? null,
      etagRaw: rawTag,
      bytes: Number.isFinite(bytes) ? bytes : 0,
      lastModified: pickTag(xml, 'getlastmodified'),
    };
  }

  async get(fileName) {
    const url = this.urlFor(fileName);
    const response = await this.#request('GET', url);
    this.#checkAuth(response);
    if (response.status === 404) throw new WebDavError('not-found', '远端还没有库文件', 404);
    if (!response.ok) throw new WebDavError('get-failed', `下载失败：HTTP ${response.status}`, response.status);
    const text = await response.text();
    const rawTag = response.headers.get('etag') ?? null;
    return { text, etag: (rawTag ?? '').replace(/^W\//, '').replace(/"/g, '') || null, etagRaw: rawTag };
  }

  /**
   * 上传。传 ifMatch 时用 If-Match 做条件写；412 表示远端已被别人改过。
   */
  async put(fileName, text, { ifMatch } = {}) {
    const url = this.urlFor(fileName);
    const headers = { 'content-type': 'application/json; charset=utf-8' };
    // If-Match 只接受强比较器：先去掉弱标记 W/ 与已有引号，再加引号。
    if (ifMatch) {
      const strong = String(ifMatch).replace(/^W\//, '').replace(/^"/, '').replace(/"$/, '');
      headers['if-match'] = `"${strong}"`;
    }
    const response = await this.#request('PUT', url, { body: text, headers });
    this.#checkAuth(response);
    if (response.status === 412) throw new WebDavError('precondition-failed', '远端在同步期间被修改过', 412);
    if (!response.ok) throw new WebDavError('put-failed', `上传失败：HTTP ${response.status}`, response.status);
    const rawTag = response.headers.get('etag') ?? null;
    return { etag: (rawTag ?? '').replace(/^W\//, '').replace(/"/g, '') || null, etagRaw: rawTag };
  }

  /**
   * 逐级创建目录；已存在（405/301）视为成功。
   */
  async ensureDir() {
    const parts = this.remoteDir.split('/').filter(Boolean);
    let current = '';
    for (const part of parts) {
      current += `/${part}`;
      const response = await this.#request('MKCOL', `${this.baseUrl}${this.#encodePath(current)}`);
      this.#checkAuth(response);
      if (![201, 200, 204, 301, 405].includes(response.status)) {
        throw new WebDavError('mkcol-failed', `创建远端目录失败：HTTP ${response.status}`, response.status);
      }
    }
  }
}
