# TODO

## 功能进度

| 功能 | 状态 | 当前规格 | 当前变更 | 验证证据 |
|---|---|---|---|---|
| 空 Composer Tab 唤起与工具栏回退 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | GUI 实测 AC-01/02（2026-11-24） |
| 全键盘搜索、默认与变体选择、可编辑插入 | 完成 | `specs/current.md` | `specs/changes/0003-interaction-polish.md` | `test/search.test.js` 7 项；GUI 实测 AC-03/07/08 |
| 独立管理页与本地共享 Prompt 库 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/host.test.js`；真实 `/state`、`/export` 200；GUI 导出/模板/导入实测 |
| 作者精选来源、可选“对我有效”标记与使用统计 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js` 版本与有效性断言 |
| 显式导入导出与单写入方保护 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js`、`test/host.test.js`、`test/multiprofile.test.js`；真实 baseRev 409、跨站 403、text/plain 415 |
| 云端同步（WebDAV 快照） | 进行中 | `specs/current.md` | `specs/changes/0004-sync-webdav.md` | 自动化 67 项（同步相关 27）；真实坚果云往返待实测 |

## 当前状态

代码版本 `0.2.9`，已发布 `dsh-prompt-palette@0.2.8`（npm `latest=0.2.8`，GitHub tag 至 `v0.2.8`）。`0.2.4`–`0.2.8` 修交互；`0.2.9` 新增 WebDAV 快照同步。`node --test` 67 项通过；AC-28..AC-33 待真实坚果云实测。私人包在仓库外。

## 下一步

1. 【同步】用坚果云账号实测一次往返 —— 填入地址与应用密码，在一台设备上传、另一台下载，确认 rev 与条目一致；验证方式：管理页"立即同步"结果 + 两台设备条目数对比。
2. 【同步】补冲突场景实测 —— 两侧各改一条后同步，确认提示冲突、生成 `library.conflict-<时间戳>.json` 且库未被改写。
3. 【同步】Gist 后端 —— 通过 GitHub Token 读写私有 Gist，条件写退化为 rev 比较；验证方式：`test/sync-gist.test.js` + 真实 Gist 往返。
4. 【同步】S3 兼容后端 —— 用条件写 PUT 上传快照；验证方式：`test/sync-s3.test.js` + 对象存储实测。
5. 【内容】核对作者原文措辞 —— OpenCLI 扩展可用后 `weixin download` 比对仓库外 JSON。
6. 【内容】作者精选仅限私下使用 —— 提交前确认公开仓库与制品不含原文。

## 阻塞

真实 WebDAV 往返需要用户提供坚果云应用密码（本机填写，不写入仓库）。`npm publish` 需用户本机执行（2FA）。作者原文的公开再分发许可未获得，保持不内置。
