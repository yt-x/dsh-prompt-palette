# 变更 0006：冲突后的显式选择

## 目标

冲突提示让用户在管理页选择保留哪一份，但 0.2.9 只有提示与本地副本，没有选择入口。补上“保留本地 / 保留远端”的显式操作，并让选择结果立即生效。

## 范围

- `lib/sync-run.js` 新增 `resolveSyncConflict({ store, config, client, choice })`：
  - `choice = 'local'`：用本地库覆盖远端（条件写，期间远端再变则仍按冲突处理并重新提示）；
  - `choice = 'remote'`：先备份本地库，再用远端库覆盖本地。
- 宿主新增 `POST /sync/resolve`（`{ choice }`），返回与 `/sync/run` 相同结构；冲突时把两侧 rev 记入 `sync.json` 并在 `/sync` 摘要中返回。
- 管理页同步状态栏上方在最近一次为冲突时显示冲突条：两侧 rev、提示文本、“保留本地”“保留远端”两个按钮。
- 版本升到 `0.3.0`。

## 任务

- [x] `resolveSyncConflict` 与 `lib/sync-run.js` 导出。
- [x] `POST /sync/resolve` 路由，复用条件写与备份逻辑。
- [x] 管理页冲突条与按钮；成功后刷新列表与同步状态。
- [x] 测试：`test/sync-run.test.js` 新增保留本地/保留远端两项；`test/client-manager.test.js` 新增按钮渲染与提交选择。
- [ ] 另一台机器的真实冲突用新版本走一遍。

## 验收

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-42 | 冲突提示出现“保留本地”“保留远端”按钮；保留本地覆盖远端，保留远端覆盖本地并先备份 | `test/sync-run.test.js`「冲突解决：保留本地」「冲突解决：保留远端」；`test/client-manager.test.js`「冲突时显示保留本地/保留远端按钮」 |

## 验证

- `node --test`：待全量统计。
- `node --check index.js`、`lib/sync-run.js`、`lib/sync.js`、`client.js`：通过。

## 未做

- 冲突的条目级合并（仍为整库二选一）。
- 自动清理旧的 `library.conflict-*` 副本。
