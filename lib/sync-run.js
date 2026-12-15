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
