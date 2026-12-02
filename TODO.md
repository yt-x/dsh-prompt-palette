# TODO

## 功能进度

| 功能 | 状态 | 当前规格 | 当前变更 | 验证证据 |
|---|---|---|---|---|
| 空 Composer Tab 唤起与工具栏回退 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | GUI 实测 AC-01/02（2026-11-24） |
| 全键盘搜索、默认与变体选择、可编辑插入 | 完成 | `specs/current.md` | `specs/changes/0003-interaction-polish.md` | `test/search.test.js` 7 项；GUI 实测 AC-03/07/08 |
| 独立管理页与本地共享 Prompt 库 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/host.test.js`；真实 `/state`、`/export` 200；GUI 导出/模板/导入实测 |
| 作者精选来源、可选“对我有效”标记与使用统计 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js` 版本与有效性断言 |
| 显式导入导出与单写入方保护 | 完成 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js`、`test/host.test.js`、`test/multiprofile.test.js`；真实 baseRev 409、跨站 403、text/plain 415 |

## 当前状态

代码版本 `0.2.8`，已发布 `dsh-prompt-palette@0.2.8`（npm `latest=0.2.8`，shasum `287fbcbd`，8 文件；GitHub `yt-x/dsh-prompt-palette` tag 至 `v0.2.8`）。`0.2.4`–`0.2.8`：右键展开变体、按钮开关、切换不覆盖未保存正文、修复误插入与变体选中、提示条编辑即消失。`node --test` 35 项通过，AC-21..AC-27 已有自动化证据。本机 `desktop` Profile 已更新到 0.2.8，源文件校验与仓库一致，`/state` 200（`rev:41`、11 条）。私人包在仓库外。

## 下一步

1. 【复核】在已更新的 0.2.8 上逐项确认四件事 —— 右键只展开不插入、选中变体保存后插入为其正文、按钮二次点击关闭、提示条编辑即消失；验证方式：GUI 操作并记录结论。
2. 【试用】两周自然复用并观察 —— 成功插入自动计数，人工记录是否只小改；满 10 次且多数只小改再评估扩功能。
3. 【内容】核对 10 条作者原文措辞 —— OpenCLI 扩展可用后 `weixin download` 取 Markdown 与仓库外 JSON 比对。
4. 【内容】作者精选仅限私下使用 —— 提交前确认公开仓库、源码包、文档包与制品不含原文。

## 阻塞

无阻塞。`npm publish` 需用户本机执行（2FA 无法非交互）；2026-12-02 已完成 0.2.8 发布。作者原文的公开再分发许可未获得，保持不内置。
