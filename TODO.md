# TODO

## 功能进度

| 功能 | 状态 | 当前规格 | 当前变更 | 验证证据 |
|---|---|---|---|---|
| 空 Composer Tab 唤起与工具栏回退 | 进行中 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | 待真实 GUI 运行验证 |
| 全键盘搜索、默认与变体选择、可编辑插入 | 进行中 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/search.test.js` 7 项通过 |
| 独立管理页与本地共享 Prompt 库 | 进行中 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/host.test.js` 路径与接口断言；真实 `/state`、`/export` 200 |
| 作者精选来源、可选“对我有效”标记与使用统计 | 进行中 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js` 版本与有效性断言 |
| 显式导入导出与单写入方保护 | 进行中 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js`、`test/host.test.js`；真实 baseRev 冲突 409 |

## 当前状态

插件已装入 `profiles/desktop/node_modules/@local/dsh-prompt-palette` 并在 Profile `cordis.patch.yml` 追加 insert 行；重启后 host 半区确认加载：`GET /__prompt-palette/api/state` 200（rev 0、空库）、`createEntry`/`deleteEntry` 200、旧 `baseRev` 重放 409 conflict、`GET /export` 200，库落盘 `$DSH_HOME/storages/prompt-palette/library.json`。`node --test` 25 项通过，`node --check` 两个入口通过，`python tools/verify_docs.py .` 全部通过。GUI 半区（Tab 面板、工具栏按钮、管理页）尚未目视验证。

## 下一步

1. 【GUI 验收】在空 Composer 按 Tab、输入搜索、方向键与 Enter 插入 —— 记录插入前后草稿文本、焦点位置、非空草稿与原生 `/` 菜单是否被劫持。
2. 【GUI 验收】验证 Esc 关闭草稿不变、工具栏回退按钮、空库/无结果提示与插入时草稿已变的失败提示 —— 逐项截图或记录原文。
3. 【多 Profile】新建干净 Profile 指向同一 DSH_HOME —— 确认 AC-18 不覆盖已有库且能读到同一条目。
4. 【收尾】把运行验证结论回写 `specs/changes/0002-implement-palette.md` 与本表 —— 重跑 `python tools/verify_docs.py .` 确认 `全部通过。`。

## 阻塞

GUI 目视验收需要用户操作浏览器；同源/JSON 守卫改动需下次重启 host 才生效；提交前钩子未安装（`bash ~/.agents/tools/install-gate-hook.sh D:\Idea\dsh-prompt-palette`，需授权）；作者精选包再分发许可未确认。

