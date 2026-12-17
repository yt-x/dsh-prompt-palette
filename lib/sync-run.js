/**
 * 执行一次同步：读远端 → 判定 → 拉取/推送/保留冲突副本。
 * 依赖注入 store 与 client，便于用假 WebDAV 服务做集成测试。
 */

import {
  decideSync,
  inspectRemoteLibrary,
  conflictFileName,
} from './sync.js';

const FILE = 'library.json';

export async function performSync({ store, config, client, now = new Date() } = {}) {
  const localRev = store.snapshot().rev;
  const stat = await client.stat(FILE);

  let remoteRev = null;
  let remoteText = null;
  let remoteEtag = null;
  if (stat.exists) {
    const got = await client.get(FILE);
    remoteText = got.text;
    remoteEtag = got.etagRaw ?? got.etag ?? stat.etagRaw ?? stat.etag ?? null;
    const inspected = inspectRemoteLibrary(remoteText);
    if (!inspected.ok) {
      return {
        action: 'error',
        code: inspected.code,
        message: `远端库不可用：${inspected.message}`,
        localRev,
        remoteRev: null,
      };
    }
    remoteRev = inspected.rev;
  }

  const decision = decideSync({
    localRev,
    baseRev: Number.isInteger(config.baseRev) ? config.baseRev : null,
    remoteRev,
    remoteExists: stat.exists,
  });

  if (decision.action === 'in-sync') {
    return {
      action: 'in-sync',
      message: '本地与远端一致，无需同步',
      localRev,
      remoteRev: remoteRev ?? localRev,
      etag: remoteEtag,
      baseRev: remoteRev ?? localRev,
    };
  }

  if (decision.action === 'conflict') {
    const file = store.writeConflictCopy(conflictFileName(now));
    return {
      action: 'conflict',
      message: `本地 rev ${localRev}、远端 rev ${remoteRev}，两边都有改动；本地已备份为 ${file}，请在管理页选择保留哪一份。`,
      localRev,
      remoteRev,
      conflictLocal: localRev,
      conflictRemote: remoteRev,
      conflictFile: file,
      baseRev: config.baseRev ?? null,
    };
  }

  if (decision.action === 'first-pull' || decision.action === 'pull') {
    const backup = store.backupBeforePull(now);
    store.replaceWithRemote(remoteText);
    return {
      action: 'pull',
      message: `已从远端拉取 rev ${remoteRev}${backup ? `，拉取前本地库备份为 ${backup}` : ''}`,
      localRev: remoteRev,
      remoteRev,
      etag: remoteEtag,
      baseRev: remoteRev,
    };
  }

  // push / first-push
  await client.ensureDir();
  const text = store.rawText();
  try {
    const put = await client.put(FILE, text, remoteEtag ? { ifMatch: remoteEtag } : {});
    return {
      action: 'push',
      message: remoteRev === null ? `已首次上传本地 rev ${localRev}` : `已上传本地 rev ${localRev}（远端原为 rev ${remoteRev}）`,
      localRev,
      remoteRev: localRev,
      etag: put.etag ?? null,
      baseRev: localRev,
      // Gist 首次上传会新建一个 Gist，把远端标识回写给配置。
      configPatch: put.remoteRef ? { gistId: put.remoteRef } : {},
    };
  } catch (error) {
    if (error?.code === 'precondition-failed') {
      const file = store.writeConflictCopy(conflictFileName(now));
      return {
        action: 'conflict',
        message: `上传时发现远端已被修改（本地 rev ${localRev}），已停止覆盖并备份为 ${file}；请重新同步后再选择。`,
        localRev,
        remoteRev,
        conflictFile: file,
        baseRev: config.baseRev ?? null,
      };
    }
    throw error;
  }
}

/**
 * 冲突解决：用户在管理页显式选择保留哪一份。
 * choice = 'local'  → 用本地库覆盖远端（条件写，远端在此期间被改则仍按冲突处理）
 * choice = 'remote' → 用远端库覆盖本地（先备份本地）
 */
export async function resolveSyncConflict({ store, config, client, choice, now = new Date() } = {}) {
  if (choice !== 'local' && choice !== 'remote') {
    return { action: 'error', code: 'bad-choice', message: '未知的冲突处理方式' };
  }
  const stat = await client.stat(FILE);
  if (!stat.exists) {
    return { action: 'error', code: 'remote-missing', message: '远端还没有库文件，无法按远端处理' };
  }
  const got = await client.get(FILE);
  const inspected = inspectRemoteLibrary(got.text);
  if (!inspected.ok) return { action: 'error', code: inspected.code, message: `远端库不可用：${inspected.message}` };
  const remoteRev = inspected.rev;
  const remoteEtag = got.etagRaw ?? got.etag ?? stat.etagRaw ?? stat.etag ?? null;
  const localRev = store.snapshot().rev;

  if (choice === 'remote') {
    const backup = store.backupBeforePull(now);
    store.replaceWithRemote(got.text);
    return {
      action: 'pull',
      message: `已用远端 rev ${remoteRev} 覆盖本地${backup ? `，本地旧库备份为 ${backup}` : ''}`,
      localRev: remoteRev,
      remoteRev,
      etag: remoteEtag,
      baseRev: remoteRev,
    };
  }

  await client.ensureDir();
  try {
    const put = await client.put(FILE, store.rawText(), remoteEtag ? { ifMatch: remoteEtag } : {});
    return {
      action: 'push',
      message: `已用本地 rev ${localRev} 覆盖远端（远端原为 rev ${remoteRev}）`,
      localRev,
      remoteRev: localRev,
      etag: put.etag ?? null,
      baseRev: localRev,
      configPatch: put.remoteRef ? { gistId: put.remoteRef } : {},
    };
  } catch (error) {
    if (error?.code === 'precondition-failed') {
      const file = store.writeConflictCopy(conflictFileName(now));
      return {
        action: 'conflict',
        message: `处理期间远端又被修改（本地 rev ${localRev}），已停止覆盖并备份为 ${file}，请再确认一次。`,
        localRev,
        remoteRev,
        conflictFile: file,
        baseRev: config.baseRev ?? null,
      };
    }
    throw error;
  }
}
