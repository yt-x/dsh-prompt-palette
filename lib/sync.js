/**
 * 云端同步的纯逻辑：配置校验、同步判定。
 * 只做决策，不碰网络和磁盘，便于单测。
 */

export const SUPPORTED_BACKENDS = ['webdav', 'gist'];

const DEFAULT_REMOTE_FILE = 'library.json';

function str(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * 规范化远端目录：必须以 / 开头，去掉结尾多余斜杠，禁止 .. 穿越。
 */
export function normalizeRemoteDir(input) {
  let value = str(input);
  if (value === '') return '/dsh-prompt-palette';
  if (!value.startsWith('/')) value = `/${value}`;
  value = value.replace(/\/{2,}/g, '/');
  if (value.length > 1) value = value.replace(/\/+$/, '');
  if (value.split('/').includes('..')) return null;
  return value;
}

/**
 * 校验并补全同步配置。返回值里的 config 可直接写盘，不含多余字段。
 */
export function validateSyncConfig(input = {}) {
  const backend = str(input.backend) || 'webdav';
  if (!SUPPORTED_BACKENDS.includes(backend)) {
    return { ok: false, code: 'unsupported-backend', message: `暂不支持的同步方式：${backend}` };
  }
  if (backend === 'gist') return validateGistConfig(input);
  return validateWebdavConfig(input);
}

function validateWebdavConfig(input) {
  const baseUrl = str(input.baseUrl);
  if (baseUrl === '') return { ok: false, code: 'missing-url', message: '请填写 WebDAV 地址' };
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    return { ok: false, code: 'invalid-url', message: 'WebDAV 地址不是合法 URL' };
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, code: 'invalid-url', message: 'WebDAV 地址必须以 http:// 或 https:// 开头' };
  }
  const username = str(input.username);
  if (username === '') return { ok: false, code: 'missing-username', message: '请填写 WebDAV 用户名' };
  const password = typeof input.password === 'string' ? input.password : '';
  if (password === '') return { ok: false, code: 'missing-password', message: '请填写 WebDAV 应用密码' };
  const remoteDir = normalizeRemoteDir(input.remoteDir);
  if (remoteDir === null) return { ok: false, code: 'invalid-dir', message: '远端目录不能包含 ..' };
  return {
    ok: true,
    config: {
      backend: 'webdav',
      baseUrl: baseUrl.replace(/\/+$/, ''),
      username,
      password,
      remoteDir,
      remoteFile: DEFAULT_REMOTE_FILE,
    },
  };
}

function validateGistConfig(input) {
  const token = typeof input.token === 'string' ? input.token.trim() : '';
  if (token === '') return { ok: false, code: 'missing-token', message: '请填写 GitHub Token' };
  if (!/^[A-Za-z0-9_]{20,}$/.test(token)) {
    return { ok: false, code: 'invalid-token', message: 'GitHub Token 格式不正确' };
  }
  const gistId = str(input.gistId);
  if (gistId !== '' && !/^[A-Za-z0-9]{8,64}$/.test(gistId)) {
    return { ok: false, code: 'invalid-gist', message: 'Gist ID 格式不正确' };
  }
  return {
    ok: true,
    config: {
      backend: 'gist',
      token,
      gistId: gistId || null,
      remoteFile: DEFAULT_REMOTE_FILE,
      description: str(input.description) || 'dsh-prompt-palette library',
    },
  };
}

/**
 * 对外暴露的配置摘要：绝不能带出密码。
 */
export function redactSyncConfig(config) {
  if (!config) return { configured: false };
  const common = {
    configured: true,
    backend: config.backend,
    baseRev: Number.isInteger(config.baseRev) ? config.baseRev : null,
    lastSyncAt: config.lastSyncAt ?? null,
    lastAction: config.lastAction ?? null,
    lastMessage: config.lastMessage ?? null,
    conflictLocal: Number.isInteger(config.conflictLocal) ? config.conflictLocal : null,
    conflictRemote: Number.isInteger(config.conflictRemote) ? config.conflictRemote : null,
  };
  if (config.backend === 'gist') {
    return {
      ...common,
      gistId: config.gistId ?? null,
      hasToken: typeof config.token === 'string' && config.token !== '',
    };
  }
  return {
    ...common,
    baseUrl: config.baseUrl,
    username: config.username,
    remoteDir: config.remoteDir,
    hasPassword: typeof config.password === 'string' && config.password !== '',
  };
}

/**
 * 同步判定。
 * baseRev 为 null 表示这台设备从未与该远端同步过。
 * 返回 { action, reason }，action 取值：
 *   in-sync / push / pull / conflict / first-push / first-pull
 */
export function decideSync({ localRev = 0, baseRev = null, remoteRev = null, remoteExists = false } = {}) {
  const local = Number(localRev) || 0;
  if (!remoteExists || remoteRev === null) {
    if (local === 0) return { action: 'in-sync', reason: '本地和远端都没有内容' };
    return { action: 'first-push', reason: '远端还没有库，将首次上传本地库' };
  }
  const remote = Number(remoteRev) || 0;
  if (baseRev === null || !Number.isInteger(Number(baseRev))) {
    if (local === 0) return { action: 'first-pull', reason: '本地为空，将首次下载远端库' };
    return { action: 'conflict', reason: '本地与远端都有内容且从未同步过，需要先选择保留哪一份' };
  }
  const base = Number(baseRev) || 0;
  const localChanged = local > base;
  const remoteChanged = remote > base;
  if (!localChanged && !remoteChanged) return { action: 'in-sync', reason: '本地与远端一致' };
  if (localChanged && !remoteChanged) return { action: 'push', reason: '本地有新改动，将上传' };
  if (!localChanged && remoteChanged) return { action: 'pull', reason: '远端有新改动，将下载' };
  return { action: 'conflict', reason: '本地和远端都有新改动，需要选择保留哪一份' };
}

/**
 * 冲突副本文件名：lib 目录内的安全文件名。
 */
export function conflictFileName(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = [
    now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate()),
    pad(now.getHours()), pad(now.getMinutes()), pad(now.getSeconds()),
  ].join('');
  return `library.conflict-${stamp}.json`;
}

/**
 * 校验从远端拉下来的文本是否是一份可用的库。
 * 不依赖 model.js，避免循环引用。
 */
export function inspectRemoteLibrary(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, code: 'bad-json', message: '远端库不是合法 JSON' };
  }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.entries)) {
    return { ok: false, code: 'bad-shape', message: '远端库缺少 entries 数组' };
  }
  if (!Number.isInteger(raw.rev) || raw.rev < 0) {
    return { ok: false, code: 'bad-rev', message: '远端库缺少合法的 rev' };
  }
  return { ok: true, rev: raw.rev, entries: raw.entries.length };
}
