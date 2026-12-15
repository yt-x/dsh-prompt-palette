# 变更 0004：云端同步（坚果云 WebDAV 先行）

## 目标

让同一份 Prompt 库在 2–3 台设备之间可靠地往返，冲突时必须显式提示并保留副本，不静默覆盖任何一侧的编辑。

## 范围

- 新增同步配置与同步执行接口（宿主侧，Node 环境持网）。
- 第一后端：坚果云 WebDAV（`https://dav.jianguoyun.com/dav/`，Basic 认证，应用密码）。
- 快照同步：整库 `library.json` 上传/下载；`library.lock` 不同步。
- 冲突判定基于 `rev` 与 `baseRev`，远端用 ETag 辅助；冲突时保留 `library.conflict-<时间戳>.json`。
- 管理页新增同步设置区与"立即同步"按钮，显示上次同步时间与结果。
- 凭据只存本机 `sync.json`，不进库、不进导出包。
- 版本升到 `0.3.0`（同版本内先按 `0.2.9` 递增开发）。

## 不在本轮

- GitHub Gist 与 S3 后端（接口留出，后续变更记录单独建账）。
- 字段级或版本级自动合并。
- 后台定时同步与多端实时同步。

## 任务

- [x] `lib/sync.js`：`validateSyncConfig`、`redactSyncConfig`、`decideSync`、`inspectRemoteLibrary`、`conflictFileName`。
- [x] `lib/webdav.js`：`stat`/`get`/`put`/`ensureDir`，映射 401、404、412、超时与网络错误。
- [x] `lib/sync-run.js`：一次同步的完整编排（读远端 → 判定 → 拉取/推送/冲突副本）。
- [x] 宿主：`sync.json` 读写（0600）、`GET /sync`、`POST /sync/config`、`POST /sync/run`；密码留空表示沿用已存密码。
- [x] 拉取前写 `library.before-pull-<时间戳>.json` 备份；拉取内容必须通过库格式校验才替换。
- [x] 管理页同步设置区（地址/用户名/应用密码/远端目录）与"保存配置""立即同步"，显示本地 rev、上次同步 rev 与时间。
- [x] 测试：判定矩阵 8 项、WebDAV 传输 7 项、同步编排 6 项、宿主接口 4 项、管理页 2 项。
- [x] 文档：`specs/current.md` 第 7 节同步契约与 AC-28..AC-33；`decisions/0003-cloud-sync.md`。
- [ ] 真实坚果云往返实测（需用户提供应用密码，本机执行）。

## 验收

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-28 | 本地无改动、远端 rev 前进时只拉取，不上传 | `test/sync-run.test.js`「首次同步：本地为空、远端有库」；`test/sync.test.js` 判定矩阵 |
| AC-29 | 本地 rev 前进、远端未变时只上传，不改写本地库 | `test/sync-run.test.js`「首次同步：本地有库、远端为空」 |
| AC-30 | 两侧都前进时判定冲突，本地库不变并留下 `library.conflict-<时间戳>.json` | `test/sync-run.test.js`「两侧都前进 → 冲突」；条件写失败分支「上传时远端已被改」 |
| AC-31 | 远端内容非法时拒绝替换，本地库保持原样 | `test/sync-run.test.js`「远端内容损坏」 |
| AC-32 | 凭据不出现在库文件与导出内容里 | `test/host.test.js`「同步配置：保存后读回不含密码」 |
| AC-33 | `library.lock` 不参与同步传输 | `test/webdav.test.js`「同步只碰目标库文件，不请求锁文件」 |

## 验证

- `node --test`：67 项通过（其中同步相关 27 项）。
- `node --check index.js`、`lib/sync.js`、`lib/webdav.js`、`lib/sync-run.js`、`client.js`：通过。
- `python tools/verify_docs.py .`：全部通过。
- 真实坚果云往返：待用户提供 WebDAV 应用密码后在本机执行。

## 真实环境修正

- 坚果云在上级目录不存在时对 `PROPFIND` 返回 409（不是 404），首次上传前必然遇到；`stat` 现在把 409 与 404 一律视为“文件不存在”，并补了对应测试。
- 实测 `/dav/` 根下同时存在「我的坚果云」等文件夹，说明 WebDAV 根是账号云端根目录，不是「我的坚果云」本身；默认目录 `/dsh-prompt-palette` 因此与「我的坚果云」同级，README 已按实测更正。
- 实测 `PROPFIND` 返回 207、认证通过、目标目录尚未创建（`PROPFIND` 404）。

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-39 | 上级目录不存在（409）时按“文件不存在”处理，首次上传不被阻断 | `test/webdav.test.js`「上级目录不存在（409）按“不存在”处理」 |

## 坚果云真实行为记录（实测 2026-12-15）

| 观察 | 处理 |
|---|---|
| 上级目录不存在时 `PROPFIND` 返回 409（不是 404） | 409 与 404 都视为“文件不存在” |
| `PROPFIND` 不返回 `getetag`，只有 `getcontentlength`/`getlastmodified` | ETag 只从 `GET` 响应头取 |
| `GET` 的 `ETag` 是不带引号的裸值 `xBd7…` | 条件写原样回显；补引号会 412 |
| `PUT` 带正确裸 ETag → 成功；带任何加引号的值 → 412 | 按服务端给的格式原样回传，只去弱标记 `W/` |
| `PUT` 成功但不返回新的 `ETag` | 下次同步重新 `GET` 取 |
| 首次 `PUT` 到不存在的目录路径返回 201 | 先 `MKCOL` 建目录 |

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-40 | WebDAV 条件写按服务端给的 ETag 原样回显 | `test/webdav.test.js`「裸 ETag 原样回传，不补引号；带引号的保持带引号」 |

## 真实坚果云往返实测（2026-12-15）

在用户本机用真实账号（应用密码存本机 `sync.json`，不进入仓库）跑通以下流程：

| 步骤 | 结果 |
|---|---|
| 首次同步 | `push`，远端新建 `dsh-prompt-palette/library.json`，rev 52 / 10 条 / 17,824 字节 |
| 新建条目后同步 | 本地 rev 53，`push`，远端 rev 53 / 11 条 / 18,749 字节 |
| 模拟第二台设备（临时 `DSH_HOME` + 空库） | `pull`，rev 53 / 11 条，与远端一致 |
| 第二台设备改一条并同步 | `push`，远端 rev 54 / 12 条 |
| 本地再改一条后同步 | 判定 `conflict`（本地 54、远端 54），生成 `library.conflict-<时间戳>.json`，本地库与远端均未被改写 |
| 清理测试条目并恢复 | 本地 rev 56 / 10 条；以本地为准推送后远端 rev 56 / 10 条；再次同步为 `in-sync` |

测试条目与冲突副本已删除，库恢复为测试前的 10 条。说明：第二台设备是用临时 `DSH_HOME` 模拟的，走的是同一套真实 WebDAV 传输，不是第二台物理机。

仍未做：真正两台物理设备同时使用的验证；冲突后“一键选择保留哪份”的界面（当前靠手动导出/导入）。

## 未做

- GitHub Gist、S3 兼容后端（接口按单后端实现，未抽象出多后端注册表，避免提前设计）。
- 增量或字段级合并、后台定时同步、多端实时同步。
- 冲突解决 UI：当前只提示并保留副本，选择保留哪一份需要用户手动导入。

## 当前状态

WebDAV 后端与宿主接口、管理页配置区已实现并通过自动化测试；真实坚果云往返待实测。
