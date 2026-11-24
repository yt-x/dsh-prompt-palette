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

插件已装入 `profiles/desktop/node_modules/@local/dsh-prompt-palette` 并在该 Profile `cordis.patch.yml` 追加 insert 行，重启后 host 与 client 半区均加载。`node --test` 26 项通过，`node --check` 两个入口通过，`python tools/verify_docs.py .` 全部通过；提交前门禁钩子已装（`.git/hooks/pre-commit` 调用 `tools/verify_docs.py`）。GUI 五项验收全部通过；AC-18 由 `test/multiprofile.test.js` 双进程验证并对真实库跨进程只读复核；AC-06 以代码核对与单测结案。全部 AC-01 至 AC-20 有验证落点。

## 下一步

1. 【内容】确认作者精选包再分发许可 —— 许可明确后才写内置清单，否则保持不内置。
2. 【发布】打 `v0.2.0` 版本号并补升级/回退说明的执行记录 —— `git tag` 与 README 步骤一致即可。
3. 【试用】按规格两周观察自然复用次数与修改幅度 —— 用管理页统计与自评记录，达 10 次后再决定是否扩功能。

## 阻塞

无技术阻塞。作者原文内置待用户确认再分发许可。
