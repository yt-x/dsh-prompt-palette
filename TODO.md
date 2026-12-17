# TODO

## 功能进度

| 功能 | 状态 | 当前规格 | 当前变更 | 验证证据 |
|---|---|---|---|---|
| 空 Composer Tab 唤起与工具栏回退 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | GUI 实测 AC-01/02（2026-11-24） |
| 全键盘搜索、默认与变体选择、可编辑插入 | 完成 | `specs/current.md` | `specs/changes/0003-interaction-polish.md` | `test/search.test.js` 7 项；GUI 实测 AC-03/07/08 |
| 独立管理页与本地共享 Prompt 库 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/host.test.js`；真实 `/state`、`/export` 200；GUI 导出/模板/导入实测 |
| 作者精选来源、可选“对我有效”标记与使用统计 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js` 版本与有效性断言 |
| 显式导入导出与单写入方保护 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js`、`test/host.test.js`、`test/multiprofile.test.js`；真实 baseRev 409、跨站 403、text/plain 415 |
| 云端同步（WebDAV / Gist） | 进行中 | `specs/current.md` | `0004-sync-webdav.md`、`0005-sync-gist.md` | 自动化 85 项；坚果云往返已通过；Gist 待实测 |

## 当前状态

代码版本 `0.2.9`，待发布（npm 上 `latest=0.2.8`，GitHub tag 至 `v0.2.9`）。`0.2.9` 新增云端同步：WebDAV（已真机验证）与 Gist（仅自动化测试）；`0.3.0` 新增冲突后的显式选择（保留本地/保留远端）。`node --test` 88 项通过。私人包在仓库外。

## 下一步

1. 【发布】`npm publish --access public` 发 0.3.0 —— 验证：registry `latest=0.3.0`。
2. 【同步】另一台机器用 0.3.0 重走冲突：出现“保留本地/保留远端”按钮 —— 验证：点其中一方后两台 rev 一致。
3. 【同步】Gist 真机往返实测 —— Token 填入、Gist ID 留空，确认自动建私有 Gist 并回写 ID；验证方式：GitHub 见到该 gist，第二台可拉回。
4. 【同步】两台物理设备验证 —— 第二台装 0.3.0 配同一坚果云账号拉取；验证方式：两台条目与 rev 一致。
5. 【同步】S3 兼容后端 —— 用条件写 PUT 上传快照；验证方式：`test/sync-s3.test.js` + 对象存储实测。
6. 【内容】核对作者原文与私下使用边界 —— OpenCLI 可用后 `weixin download` 比对仓库外 JSON，确认制品不含原文。

## 阻塞

`npm publish` 卡在登录态：`.npmrc` token 失效（whoami 401、publish 404），需用户 `npm login`。Gist 真机实测需用户在本机填 Token。作者原文公开再分发许可未获得，保持不内置。
