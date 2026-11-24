# TODO

## 功能进度

| 功能 | 状态 | 当前规格 | 当前变更 | 验证证据 |
|---|---|---|---|---|
| 空 Composer Tab 唤起与工具栏回退 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | GUI 实测 AC-01/02（2026-11-24） |
| 全键盘搜索、默认与变体选择、可编辑插入 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/search.test.js` 7 项；GUI 实测 AC-03/07/08 |
| 独立管理页与本地共享 Prompt 库 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/host.test.js`；真实 `/state`、`/export` 200；GUI 导出/模板/导入实测 |
| 作者精选来源、可选“对我有效”标记与使用统计 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js` 版本与有效性断言 |
| 显式导入导出与单写入方保护 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js`、`test/host.test.js`、`test/multiprofile.test.js`；真实 baseRev 409、跨站 403、text/plain 415 |

## 当前状态

版本 `0.2.0`，已装入 `profiles/desktop/node_modules/@local/dsh-prompt-palette` 并在该 Profile `cordis.patch.yml` 登记，host 与 client 半区均加载。`node --test` 26 项通过，`python tools/verify_docs.py .` 全部通过，提交前钩子已生效。GUI 五项验收通过；AC-18 双进程与真实库只读复核通过；AC-19/20 由真实 Profile 的升级、回退、再升级三次替换验证，库 `rev:5`、1 条、哈希不变。私人导入包位于仓库外 `D:\Idea\dsh-prompt-palette-private\kazike-10-prompts.json`（10 条，已用 `importEntries` 校验可导入），作者原文不入库、不入插件制品。

## 下一步

1. 【试用】在管理页导入私人包后开始两周自然使用 —— 记录复用次数与修改幅度，满 10 次且多数只小改再评估扩功能。
2. 【数据】把私人导入包导入本机库 —— 管理页「导入」选择上述 JSON，冲突策略选「跳过」。
3. 【内容】作者精选许可仅限私下使用 —— 任何提交前确认公开仓库、源码包、文档包与插件制品不含原文。

## 阻塞

无技术阻塞。作者原文的公开再分发许可未获得，保持不内置。
