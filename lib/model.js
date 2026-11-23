/**
 * Prompt 库的纯函数命令层。
 *
 * 不碰文件系统、不读时钟：所有命令都返回新库对象（旧对象不被修改），
 * 时间由调用方传入，便于测试与审计。host 半区负责持久化与并发控制。
 */

export const SCHEMA_VERSION = 1;

export const LIMITS = {
  title: 200,
  body: 20000,
  scene: 100,
  usageLog: 500,
  variants: 20,
  versions: 100,
};

export class CommandError extends Error {
  constructor(code, message, detail) {
    super(message);
    this.name = 'CommandError';
    this.code = code;
    if (detail !== undefined) this.detail = detail;
  }
}

let counter = 0;

function uid(prefix) {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}_${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function emptyLibrary(now = new Date().toISOString()) {
  return { schemaVersion: SCHEMA_VERSION, rev: 0, updatedAt: now, entries: [] };
}

function text(value) {
  return typeof value === 'string' ? value : '';
}

function validateTitle(value) {
  const title = text(value).trim();
  if (title === '') throw new CommandError('invalid-title', '标题不能为空');
  if (title.length > LIMITS.title) throw new CommandError('invalid-title', `标题超过 ${LIMITS.title} 字`);
  return title;
}

function validateBody(value) {
  const body = text(value).replace(/\r\n/g, '\n');
  if (body.trim() === '') throw new CommandError('invalid-body', 'Prompt 正文不能为空');
  if (body.length > LIMITS.body) throw new CommandError('invalid-body', `正文超过 ${LIMITS.body} 字`);
  return body;
}

function validateScene(value) {
  const scene = text(value).trim();
  if (scene.length > LIMITS.scene) throw new CommandError('invalid-scene', `场景超过 ${LIMITS.scene} 字`);
  return scene;
}

function needEntry(library, entryId) {
  const entry = library.entries.find((item) => item.id === entryId);
  if (!entry) throw new CommandError('not-found', `条目不存在：${entryId}`);
  return entry;
}

function needVariant(entry, variantId) {
  if (variantId === undefined || variantId === null) {
    const fallback = entry.variants.find((item) => item.id === entry.defaultVariantId) ?? entry.variants[0];
    if (!fallback) throw new CommandError('not-found', `条目没有变体：${entry.id}`);
    return fallback;
  }
  const variant = entry.variants.find((item) => item.id === variantId);
  if (!variant) throw new CommandError('not-found', `变体不存在：${variantId}`);
  return variant;
}

function currentVersion(variant) {
  return variant.versions.find((item) => item.id === variant.currentVersionId) ?? variant.versions[variant.versions.length - 1];
}

function pushVersion(variant, body, now) {
  const previous = currentVersion(variant);
  const version = {
    id: uid('ver'),
    text: body,
    createdAt: now,
    effective: false,
    prevEffective: previous ? previous.effective === true : false,
  };
  variant.versions.push(version);
  if (variant.versions.length > LIMITS.versions) {
    const keep = variant.versions.slice(-LIMITS.versions);
    if (!keep.some((item) => item.id === variant.currentVersionId)) keep.push(previous);
    variant.versions = keep;
  }
  variant.currentVersionId = version.id;
  return version;
}

function makeVariant(body, name, now) {
  const version = { id: uid('ver'), text: body, createdAt: now, effective: false, prevEffective: false };
  return { id: uid('var'), name, createdAt: now, currentVersionId: version.id, versions: [version] };
}

function touch(entry, now) {
  entry.updatedAt = now;
}

function normalizeImported(raw, now, regenerateIds) {
  if (!raw || typeof raw !== 'object') throw new CommandError('invalid-format', '导入条目不是对象');
  const title = validateTitle(raw.title);
  const variantsIn = Array.isArray(raw.variants) ? raw.variants : [];
  if (variantsIn.length === 0) throw new CommandError('invalid-format', `导入条目缺少变体：${title}`);
  const variants = variantsIn.map((item) => {
    const versionsIn = Array.isArray(item?.versions) ? item.versions : [];
    const versions = versionsIn
      .filter((ver) => ver && typeof ver.text === 'string' && ver.text.trim() !== '')
      .map((ver) => ({
        id: regenerateIds ? uid('ver') : text(ver.id) || uid('ver'),
        text: validateBody(ver.text),
        createdAt: text(ver.createdAt) || now,
        effective: ver.effective === true,
        prevEffective: ver.prevEffective === true,
      }));
    if (versions.length === 0) throw new CommandError('invalid-format', `导入变体没有正文：${title}`);
    const current = versions.find((ver) => ver.id === item?.currentVersionId) ?? versions[versions.length - 1];
    return {
      id: regenerateIds ? uid('var') : text(item?.id) || uid('var'),
      name: text(item?.name).trim().slice(0, 60),
      createdAt: text(item?.createdAt) || now,
      currentVersionId: current.id,
      versions,
    };
  });
  const defaultVariant =
    variants.find((item) => item.id === raw.defaultVariantId) ?? variants[0];
  return {
    id: regenerateIds ? uid('entry') : text(raw.id) || uid('entry'),
    title,
    scene: text(raw.scene).trim().slice(0, LIMITS.scene),
    source: raw.source === 'author' ? 'author' : 'user',
    favorite: raw.favorite === true,
    archivedAt: typeof raw.archivedAt === 'string' ? raw.archivedAt : null,
    createdAt: text(raw.createdAt) || now,
    updatedAt: now,
    defaultVariantId: defaultVariant.id,
    variants,
    usage: {
      count: Number.isFinite(raw.usage?.count) ? Math.max(0, Math.floor(raw.usage.count)) : 0,
      lastUsedAt: typeof raw.usage?.lastUsedAt === 'string' ? raw.usage.lastUsedAt : null,
      log: Array.isArray(raw.usage?.log) ? raw.usage.log.slice(-LIMITS.usageLog) : [],
    },
  };
}

const handlers = {
  createEntry(library, command, now) {
    const input = command.entry ?? {};
    if (library.entries.length >= 5000) throw new CommandError('library-full', '条目数量已达上限 5000');
    const variant = makeVariant(validateBody(input.body), '', now);
    const entry = {
      id: uid('entry'),
      title: validateTitle(input.title),
      scene: validateScene(input.scene),
      source: input.source === 'author' ? 'author' : 'user',
      favorite: false,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
      defaultVariantId: variant.id,
      variants: [variant],
      usage: { count: 0, lastUsedAt: null, log: [] },
    };
    library.entries.push(entry);
    return { entryId: entry.id, variantId: variant.id, versionId: variant.currentVersionId };
  },

  updateEntry(library, command, now) {
    const entry = needEntry(library, command.entryId);
    const patch = command.patch ?? {};
    if (patch.title !== undefined) entry.title = validateTitle(patch.title);
    if (patch.scene !== undefined) entry.scene = validateScene(patch.scene);
    if (patch.source !== undefined) entry.source = patch.source === 'author' ? 'author' : 'user';
    if (patch.favorite !== undefined) entry.favorite = patch.favorite === true;
    touch(entry, now);
    return { entryId: entry.id };
  },

  editBody(library, command, now) {
    const entry = needEntry(library, command.entryId);
    const variant = needVariant(entry, command.variantId);
    const version = pushVersion(variant, validateBody(command.text), now);
    touch(entry, now);
    return { entryId: entry.id, variantId: variant.id, versionId: version.id };
  },

  addVariant(library, command, now) {
    const entry = needEntry(library, command.entryId);
    if (entry.variants.length >= LIMITS.variants) throw new CommandError('variant-limit', `变体数量已达上限 ${LIMITS.variants}`);
    const name = text(command.name).trim();
    if (name === '') throw new CommandError('invalid-variant-name', '变体名不能为空');
    if (entry.variants.some((item) => item.name === name)) throw new CommandError('duplicate-variant', `变体重名：${name}`);
    const variant = makeVariant(validateBody(command.text), name, now);
    entry.variants.push(variant);
    if (command.makeDefault === true) entry.defaultVariantId = variant.id;
    touch(entry, now);
    return { entryId: entry.id, variantId: variant.id, versionId: variant.currentVersionId };
  },

  setDefaultVariant(library, command, now) {
    const entry = needEntry(library, command.entryId);
    const variant = needVariant(entry, command.variantId);
    entry.defaultVariantId = variant.id;
    touch(entry, now);
    return { entryId: entry.id, variantId: variant.id };
  },

  archiveEntry(library, command, now) {
    const entry = needEntry(library, command.entryId);
    entry.archivedAt = now;
    touch(entry, now);
    return { entryId: entry.id };
  },

  restoreEntry(library, command, now) {
    const entry = needEntry(library, command.entryId);
    entry.archivedAt = null;
    touch(entry, now);
    return { entryId: entry.id };
  },

  setEffective(library, command, now) {
    const entry = needEntry(library, command.entryId);
    const variant = needVariant(entry, command.variantId);
    const version = currentVersion(variant);
    version.effective = command.effective === true;
    touch(entry, now);
    return { entryId: entry.id, variantId: variant.id, versionId: version.id, effective: version.effective };
  },

  restoreVersion(library, command, now) {
    const entry = needEntry(library, command.entryId);
    const variant = needVariant(entry, command.variantId);
    const version = variant.versions.find((item) => item.id === command.versionId);
    if (!version) throw new CommandError('not-found', `版本不存在：${command.versionId}`);
    variant.currentVersionId = version.id;
    touch(entry, now);
    return { entryId: entry.id, variantId: variant.id, versionId: version.id, effective: version.effective === true };
  },

  recordUsage(library, command, now) {
    const entry = needEntry(library, command.entryId);
    const variant = needVariant(entry, command.variantId);
    entry.usage.count += 1;
    entry.usage.lastUsedAt = now;
    entry.usage.log.push({ variantId: variant.id, versionId: variant.currentVersionId, at: now });
    if (entry.usage.log.length > LIMITS.usageLog) {
      entry.usage.log = entry.usage.log.slice(-LIMITS.usageLog);
    }
    return { entryId: entry.id, count: entry.usage.count };
  },

  deleteEntry(library, command) {
    const index = library.entries.findIndex((item) => item.id === command.entryId);
    if (index < 0) throw new CommandError('not-found', `条目不存在：${command.entryId}`);
    library.entries.splice(index, 1);
    return { entryId: command.entryId };
  },

  importEntries(library, command, now) {
    const payload = command.payload;
    if (!payload || typeof payload !== 'object' || payload.schemaVersion !== SCHEMA_VERSION || !Array.isArray(payload.entries)) {
      throw new CommandError('invalid-format', '导入文件格式不正确或版本不受支持');
    }
    const conflict = command.conflict === 'copy' ? 'copy' : 'skip';
    const existingIds = new Set(library.entries.map((item) => item.id));
    const existingTitles = new Set(library.entries.map((item) => item.title.trim().toLowerCase()));
    let added = 0;
    let skipped = 0;
    let renamed = 0;
    for (const raw of payload.entries) {
      const entry = normalizeImported(raw, now, conflict === 'copy');
      const conflictHit = existingIds.has(entry.id) || existingTitles.has(entry.title.toLowerCase());
      if (!conflictHit) {
        library.entries.push(entry);
        existingIds.add(entry.id);
        existingTitles.add(entry.title.toLowerCase());
        added += 1;
        continue;
      }
      if (conflict === 'skip') {
        skipped += 1;
        continue;
      }
      let title = `${entry.title}（副本）`.slice(0, LIMITS.title);
      let n = 2;
      while (existingTitles.has(title.toLowerCase())) {
        title = `${entry.title}（副本 ${n}）`.slice(0, LIMITS.title);
        n += 1;
      }
      entry.title = title;
      library.entries.push(entry);
      existingIds.add(entry.id);
      existingTitles.add(title.toLowerCase());
      added += 1;
      renamed += 1;
    }
    return { added, skipped, renamed };
  },
};

/**
 * 执行一条命令，返回 { library, result }。传入的 library 不会被修改。
 */
export function applyCommand(library, command, now = new Date().toISOString()) {
  if (!command || typeof command !== 'object' || typeof command.type !== 'string') {
    throw new CommandError('invalid-command', '命令格式不正确');
  }
  const handler = handlers[command.type];
  if (!handler) throw new CommandError('unknown-command', `未知命令：${command.type}`);
  const next = {
    ...library,
    entries: structuredClone(library.entries),
  };
  const result = handler(next, command, now);
  next.rev = (library.rev ?? 0) + 1;
  next.updatedAt = now;
  next.schemaVersion = SCHEMA_VERSION;
  return { library: next, result };
}

export function exportPayload(library, now = new Date().toISOString()) {
  return { schemaVersion: SCHEMA_VERSION, exportedAt: now, entries: structuredClone(library.entries) };
}

export function sanitizeLoadedLibrary(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.entries)) {
    throw new CommandError('invalid-format', '库文件损坏：缺少 entries 数组');
  }
  if (raw.schemaVersion !== undefined && raw.schemaVersion !== SCHEMA_VERSION) {
    throw new CommandError('unsupported-version', `库文件版本 ${raw.schemaVersion} 不受支持（当前 ${SCHEMA_VERSION}）`);
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    rev: Number.isFinite(raw.rev) ? raw.rev : 0,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    entries: raw.entries,
  };
}
