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

代码版本 `0.2.8`，已发布版本为 `0.2.3`（GitHub `yt-x/dsh-prompt-palette`，tag 至 `v0.2.7`）。`0.2.4`–`0.2.8`：右键展开变体、按钮开关、切换不覆盖未保存正文、修复误插入与变体选中、提示条编辑即消失。`node --test` 35 项通过，AC-21..AC-27 已有自动化证据，GUI 目视复核待重启。本机 `desktop` Profile 由应用内插件管理器安装，`/state` 200、`library.lock` 由宿主持有；私人包在仓库外。

## 下一步

1. 【复核】重启 Harness 后目视复核 0.2.8 —— 右键只展开不插入、选中变体保存后插入为其正文、按钮二次点击关闭、提示条编辑即消失；验证方式：GUI 逐项操作并记录。
2. 【发布】由用户 `npm publish` 0.2.8 并在应用内插件管理器更新 —— 验证：registry `latest=0.2.8`，`/state` 正常。
3. 【试用】两周自然复用并观察 —— 成功插入自动计数，人工记录是否只小改；满 10 次且多数只小改再评估扩功能。
4. 【内容】核对 10 条作者原文措辞 —— OpenCLI 扩展可用后 `weixin download` 取 Markdown 与仓库外 JSON 比对。
5. 【内容】作者精选仅限私下使用 —— 提交前确认公开仓库、源码包、文档包与制品不含原文。

## 阻塞

无技术阻塞。`npm publish` 需用户本机执行（2FA 无法非交互）。2026-12-02 实测 `.npmrc` 的 `_authToken`（`npm_4WKO…`）已失效：`/-/whoami` 401、`npm publish` 404，需重新 `npm login` 再发 0.2.8。作者原文的公开再分发许可未获得，保持不内置。





