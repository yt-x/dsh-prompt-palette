# TODO

## 功能进度

| 功能 | 状态 | 当前规格 | 当前变更 | 验证证据 |
|---|---|---|---|---|
| 空 Composer Tab 唤起与工具栏回退 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | GUI 实测 AC-01/02（2026-11-24） |
| 全键盘搜索、默认与变体选择、可编辑插入 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/search.test.js` 7 项；GUI 实测 AC-03/07/08 |
| 独立管理页与本地共享 Prompt 库 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/host.test.js`；真实 `/state`、`/export` 200；GUI 导出/模板/导入实测 |
| 作者精选来源、可选“对我有效”标记与使用统计 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js` 版本与有效性断言 |
| 显式导入导出与单写入方保护 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js`、`test/host.test.js`；真实 baseRev 409、跨站 403、text/plain 415 |

## 当前状态

插件已装入 `profiles/desktop/node_modules/@local/dsh-prompt-palette` 并在该 Profile `cordis.patch.yml` 追加 insert 行，重启后 host 与 client 半区均加载。`node --test` 25 项通过，`node --check` 两个入口通过，`python tools/verify_docs.py .` 全部通过。GUI 五项验收（Tab 弹出与不劫持、工具栏按钮、搜索与插入、Esc、管理页导入导出）全部通过；AC-18 多 Profile 共享未实测；AC-06 以代码与单测结案。

## 下一步

1. 【多 Profile】另建 Profile 指向同一 DSH_HOME，重启后确认读到同一条目且不覆盖既有库 —— 比对库文件 `rev` 与内容（AC-18）。
2. 【门禁】装提交前钩子 `bash ~/.agents/tools/install-gate-hook.sh D:\Idea\dsh-prompt-palette` —— 需用户授权后执行，`verify_docs.py` 不再报 G0 WARN。
3. 【内容】确认作者精选包再分发许可 —— 许可明确后才写内置清单，否则保持不内置。

## 阻塞

无技术阻塞。AC-18 需要一次 Harness 重启；提交前钩子与作者原文内置均待用户授权或确认。
