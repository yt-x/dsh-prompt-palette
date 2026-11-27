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

版本 `0.2.1`，已发布 npm 与 GitHub（https://github.com/yt-x/dsh-prompt-palette ，tag `v0.2.0`/`v0.2.1`）。本机 `desktop` Profile 已从 `@local` 手工安装迁到 npm 安装：登记进 `dsh.profile.bundles` 与 `dependencies`（`^0.2.1`），`@local` 目录与手工 insert 已移除；CLI 拒绝 `desktop`，迁移经 `runPlugin` 完成。host 半区可 `import`。`node --test` 26 项通过，文档门禁通过，提交前钩子生效。GUI 五项验收、AC-18 双进程、AC-19/20 升级回退实测均通过。私人包在仓库外 `D:\Idea\dsh-prompt-palette-private\kazike-10-prompts.json`，已导入本机库（`rev:6`、11 条），原文不入库、不入制品。迁移后尚未重启 Harness，npm 安装形态待回归。

## 下一步

1. 【试用】开始两周自然使用并观察复用效果 —— 每次成功插入自动计数，人工记录是否只小改；满 10 次且多数只小改再评估扩功能。
2. 【内容】开启 Chrome 的 OpenCLI 扩展后核对 10 条作者原文措辞 —— `opencli weixin download --url <文章>` 取 Markdown，与 `D:\Idea\dsh-prompt-palette-private\kazike-10-prompts.json` 逐条比对，有差异只改该仓库外文件。
3. 【内容】作者精选许可仅限私下使用 —— 任何提交前确认公开仓库、源码包、文档包与插件制品不含原文。

## 阻塞

无技术阻塞。作者原文的公开再分发许可未获得，保持不内置。
