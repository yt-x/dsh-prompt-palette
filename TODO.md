# TODO

## 功能进度

| 功能 | 状态 | 当前规格 | 当前变更 | 验证证据 |
|---|---|---|---|---|
| 空 Composer Tab 唤起与工具栏回退 | 进行中 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | 待真实 GUI 运行验证 |
| 全键盘搜索、默认与变体选择、可编辑插入 | 进行中 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/search.test.js` 7 项通过 |
| 独立管理页与本地共享 Prompt 库 | 进行中 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/host.test.js` 路径与接口断言 |
| 作者精选来源、可选“对我有效”标记与使用统计 | 进行中 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js` 版本与有效性断言 |
| 显式导入导出与单写入方保护 | 进行中 | `specs/current.md` | `specs/changes/0002-implement-palette.md` | `test/model.test.js`、`test/host.test.js` |

## 当前状态

插件已安装到 `profiles/desktop/node_modules/@local/dsh-prompt-palette`（index.js、client.js、lib、package.json、cordis.patch.yml），并在该 Profile 的 `cordis.patch.yml` 追加 insert 行；YAML 解析 19 个 op、末尾为 prompt-palette，安装副本 `import()` 导出 `apply` 与 `inject: webServer`。`node --test` 24 项通过，`node --check` 两个入口通过，`python tools/verify_docs.py .` 全部通过。真实 GUI 尚未验证，因为需要重启 Harness 才会加载新插件。

## 下一步

1. 【运行验证】重启 Harness 后在空 Composer 按 Tab、输入搜索、方向键与 Enter 插入 —— 记录插入前后草稿文本、焦点位置、非空草稿与原生 `/` 菜单是否被劫持。
2. 【运行验证】验证 Esc 关闭草稿不变、工具栏回退按钮、无结果提示与插入时草稿已变的失败提示 —— 逐项截图或记录原文。
3. 【多 Profile】新建干净 Profile 指向同一 DSH_HOME —— 确认 AC-18 不覆盖已有库且能读到同一条目。
4. 【收尾】把运行验证结论回写 `specs/changes/0002-implement-palette.md` 与本表 —— 重跑 `python tools/verify_docs.py .` 确认 `全部通过。`。

## 阻塞

需要用户重启 Harness 才能完成运行验证；提交前钩子未安装（`bash ~/.agents/tools/install-gate-hook.sh D:\Idea\dsh-prompt-palette`，需授权）。作者精选包的再分发许可仍未确认。
