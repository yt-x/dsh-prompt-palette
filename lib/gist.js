/**
 * GitHub Gist 后端：一个私有 Gist 存放 library.json。
 * Gist API 没有条件写，冲突检测靠 ETag/If-None-Match 预检 + 写入前比对。
 */
import { WebDavError } from './webdav.js';

const API = 'https://api.github.com';

function stripEtag(value) {
  return (value ?? '').replace(/^W\//, '').replace(/"/g, '') || null;
}

export class GistClient {
  constructor({
    token,
    gistId = null,
    filename = 'library.json',
    description = 'dsh-prompt-palette library',
    apiBase = API,
    timeoutMs = 20000,
    fetchImpl = globalThis.fetch,
  }) {
    if (typeof fetchImpl !== 'function') throw new WebDavError('no-fetch', '当前环境没有可用的 fetch');
    this.token = token;
    this.gistId = gistId;
    this.filename = filename;
    this.description = description;
    this.timeoutMs = timeoutMs;
    this.fetch = fetchImpl;
    this.apiBase = String(apiBase).replace(/\/+$/, '');
  }

  async #request(method, url, { body, headers = {} } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetch(url, {
        method,
        body,
        headers: {
          authorization: `Bearer ${this.token}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          'user-agent': 'dsh-prompt-palette',
          ...(body ? { 'content-type': 'application/json' } : {}),
          ...headers,
        },
        signal: controller.signal,
        redirect: 'follow',
      });
      if (response.status === 401) {
        throw new WebDavError('unauthorized', 'Gist 认证失败，请检查 GitHub Token', 401);
      }
      if (response.status === 403) {
        throw new WebDavError('forbidden', 'GitHub 拒绝了请求（可能是 Token 权限不足或触发限流）', 403);
      }
      return response;
    } catch (error) {
      if (error instanceof WebDavError) throw error;
      if (error?.name === 'AbortError') throw new WebDavError('timeout', `请求超时（${this.timeoutMs}ms）`);
      throw new WebDavError('network', `无法连接 GitHub：${error?.message ?? error}`);
    } finally {
      clearTimeout(timer);
    }
  }

  async #readGist() {
    const response = await this.#request('GET', `${this.apiBase}/gists/${this.gistId}`);
    if (response.status === 404) return null;
    if (!response.ok) throw new WebDavError('gist-read-failed', `读取 Gist 失败：HTTP ${response.status}`, response.status);
    return response;
  }

  async stat() {
    if (!this.gistId) return { exists: false, etag: null, etagRaw: null, bytes: 0 };
    const response = await this.#readGist();
    if (!response) return { exists: false, etag: null, etagRaw: null, bytes: 0 };
    const json = await response.json();
    const file = json.files?.[this.filename];
    if (!file) return { exists: false, etag: null, etagRaw: null, bytes: 0 };
    return { exists: true, etag: stripEtag(response.headers.get('etag')), etagRaw: response.headers.get('etag'), bytes: file.size ?? 0 };
  }

  async get() {
    if (!this.gistId) throw new WebDavError('not-found', '还没有绑定 Gist', 404);
    const response = await this.#readGist();
    if (!response) throw new WebDavError('not-found', '远端 Gist 不存在或无权访问', 404);
    const json = await response.json();
    const file = json.files?.[this.filename];
    if (!file) throw new WebDavError('not-found', `Gist 中没有 ${this.filename}`, 404);
    let text = file.content ?? '';
    if (file.truncated && file.raw_url) {
      const raw = await this.#request('GET', file.raw_url);
      if (!raw.ok) throw new WebDavError('gist-read-failed', `下载 Gist 内容失败：HTTP ${raw.status}`, raw.status);
      text = await raw.text();
    }
    return { text, etag: stripEtag(response.headers.get('etag')), etagRaw: response.headers.get('etag') };
  }

  /**
   * 没有 gistId 时创建新 Gist；有则先用 If-None-Match 预检，确认没被别人改过再 PATCH。
   */
  async put(text, { ifMatch } = {}) {
    if (!this.gistId) {
      const response = await this.#request('POST', `${this.apiBase}/gists`, {
        body: JSON.stringify({
          description: this.description,
          public: false,
          files: { [this.filename]: { content: text } },
        }),
      });
      if (!response.ok) throw new WebDavError('gist-create-failed', `创建 Gist 失败：HTTP ${response.status}`, response.status);
      const json = await response.json();
      this.gistId = json.id;
      return { etag: stripEtag(response.headers.get('etag')), etagRaw: response.headers.get('etag'), remoteRef: json.id };
    }

    if (ifMatch) {
      const probe = await this.#request('GET', `${this.apiBase}/gists/${this.gistId}`, { headers: { 'if-none-match': ifMatch } });
      // GitHub 返回弱 ETag（W/"..."），必须原样回传，去掉前缀就永远匹配不上。
      if (probe.status !== 304) {
        throw new WebDavError('precondition-failed', '远端 Gist 在同步期间被修改过', 412);
      }
    }

    const response = await this.#request('PATCH', `${this.apiBase}/gists/${this.gistId}`, {
      body: JSON.stringify({ files: { [this.filename]: { content: text } } }),
    });
    if (response.status === 404) throw new WebDavError('not-found', '远端 Gist 已被删除', 404);
    if (!response.ok) throw new WebDavError('gist-update-failed', `更新 Gist 失败：HTTP ${response.status}`, response.status);
    return { etag: stripEtag(response.headers.get('etag')), etagRaw: response.headers.get('etag'), remoteRef: this.gistId };
  }

  async ensureDir() {
    /* Gist 没有目录概念 */
  }
}
