# 变更 0005：Gist 同步后端

## 目标

在 WebDAV 之外提供第二种零运维后端：用一个私有 Gist 存放 `library.json`，方便只有 GitHub Token、没有 WebDAV 账号的场景。

## 范围

- 新增 `lib/gist.js`：`stat`/`get`/`put`（创建与更新）/`ensureDir` 空实现。
- 同步配置支持 `backend: 'gist'`：`token` 必填、`gistId` 可留空（首次上传时自动创建并回写）。
- 首次上传创建私有 Gist（`public: false`），Gist 内文件名固定 `library.json`。
- 冲突检测：Gist API 不支持条件写，改为读取时记录 ETag，写入前用 `If-None-Match` 预检；返回 200 说明远端变了，按冲突处理。
- 文件内容被截断（`truncated`）时回落到 `raw_url` 读全文。
- 管理页同步区增加后端选择，按后端显示不同字段。
- 与 WebDAV 共用同一套 `rev`/`baseRev` 判定与冲突副本机制。
- 版本仍为 `0.2.9`（该版本尚未发布，两个后端同批发布）。

## 决策

- 复用 `decideSync`：Gist 的远端 rev 仍取自文件内容里的 `rev`，不为后端单独造版本号。
- Token 只存本机 `sync.json`，与 WebDAV 应用密码同等待遇；管理页不回显，留空表示沿用。
- 不引入 GitHub 客户端依赖，直接走 REST（`GET/POST/PATCH /gists`）。

## 任务

- [x] `lib/gist.js` 与 `apiBase` 注入（便于用假服务测试）。
- [x] `validateSyncConfig` 分后端校验；`redactSyncConfig` 输出 `gistId`/`hasToken`，绝不带 Token。
- [x] `performSync` 在推送结果里回写 `configPatch.gistId`，宿主合并进 `sync.json`。
- [x] 管理页后端下拉框与 Gist 字段（Token、Gist ID）。
- [x] 测试：Gist 客户端 8 项、宿主 Gist 配置 2 项、配置回写 1 项。
- [ ] 真实 GitHub Gist 往返实测（需要用户自己的 Token）。

## 验收

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-34 | 未绑定 Gist 时首次同步创建私有 Gist，并把新 ID 回写配置 | `test/sync-run.test.js`「Gist 首次上传后把新建的 Gist ID 回写给配置」；`test/gist.test.js`「首次上传会创建私有 Gist」 |
| AC-35 | 远端在读取后被修改时，写入被拒绝并判定冲突，不覆盖 | `test/gist.test.js`「ETag 过期时上传被判定为 precondition-failed」 |
| AC-36 | Token 不出现在接口响应、库文件与导出内容中 | `test/host.test.js`「Gist 同步配置：Token 留空沿用已存值…」；`test/gist.test.js`「Gist 配置摘要不含 Token」 |

## 验证

- `node --test`：76 项通过（Gist 相关 11 项）。
- `node --check client.js`、`index.js`、`lib/gist.js`、`lib/sync.js`：通过。
- `python tools/verify_docs.py .`：全部通过。
- 真实 Gist 往返：待用户提供 Token 后执行。

## 条件写与弱 ETag

GitHub 返回的是弱 ETag（`W/"..."`）。最初实现把它去掉 `W/` 与引号再回传，预检永远匹配不上，任何一次推送都会被判成冲突。现在读接口同时返回 `etagRaw`，预检原样回传；WebDAV 的 `If-Match` 只接受强比较器，所以在发送前才去掉弱标记。

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-38 | Gist 推送使用原始弱 ETag 预检，正常写入不误判冲突 | `test/gist.test.js`「原始弱 ETag 能通过预检，写入不误判冲突」 |

## UI 调整：同步配置改为按需展开

原先同步配置表单常驻在管理页底部，即使已配置也一直占着侧边栏高度。改为：

1. 底部只保留一行状态栏：状态点、后端名、本地 rev、上次同步日期，右侧一个“配置”链接。
2. 配置表单放进绝对定位的浮层，点“配置”展开、点“收起”关闭；浮层不参与布局，不挤压列表和详情。
3. 尚未配置时自动展开一次，避免新用户找不到入口。
4. 顺带收紧整体密度：管理页头部改为粘性、列表宽度 190px、输入框与按钮高度统一、详情区间距 10px。

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-37 | 已配置时配置表单默认不渲染，点“配置”出现、点“收起”消失；未配置时自动展开 | `test/client-manager.test.js`「同步配置默认收起，点配置才展开」「未配置同步时自动展开配置表单」 |

## 同步配置内置指引

用户反馈 Gist 缺少操作指引。同步面板新增「怎么获取？」折叠指引：WebDAV 显示坚果云应用密码三步，Gist 显示 GitHub Token 生成与填写四步；切换后端时自动收起。

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-41 | 指引内容随后端切换（WebDAV 步骤 / Gist 步骤），切换后端自动收起 | `test/client-manager.test.js`「同步指引按后端显示对应步骤」 |

## 未做

- Gist 多文件拆分；当前仍是一个文件整库快照。
- 用 Gist 的提交历史做版本回滚 UI。
- S3 兼容后端。

## 当前状态

Gist 后端、配置校验、管理页选择与回写逻辑已完成并通过自动化测试；真实 GitHub 往返待实测。
