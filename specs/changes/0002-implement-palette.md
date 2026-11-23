# 变更 0002 — 实现 Tab-first Prompt 面板插件

- 状态：进行中（代码与自动化测试完成；真实 UI 运行验证待安装并重启 Harness）
- 日期：2026-11-23
- 上游规格：`specs/current.md`（AC-01 至 AC-20）

## 目标

把 `specs/current.md` 承诺的行为落成一个可安装的 DSH Desktop 本地插件 `@local/dsh-prompt-palette`：空 Composer 按 Tab 打开个人 Prompt 库，全键盘搜索与插入，独立管理页维护条目、变体、版本与有效性标记，库在 DSH_HOME 下跨 Profile 共享且单写入方。

## 范围

- 新增：`package.json`、`cordis.patch.yml`、`index.js`（host）、`client.js`（client）、`lib/model.js`、`lib/search.js`、`test/model.test.js`、`test/search.test.js`、`test/host.test.js`。
- 不改：`specs/current.md` 的行为承诺、`decisions/0001`、`decisions/0002`。

## 关键实现决策

1. **键盘接管走 `shortcuts.observeFixedInput`，不监听 window keydown。** 判定条件照抄宿主官方会话快捷键的写法：`context.region` 必须落在 `[data-conversation-region="composer"]` 内、`[data-conversation-session]` 给出 sessionId、目标不在 `[data-approval-key], iframe, .xterm, [inert]` 内，且 `gesture` 无 repeat/composing/defaultPrevented/修饰键、`context.modal === null`。满足后 `input.consume()` 再开面板，因此非空草稿、原生 `/`、`@` 菜单与其它快捷键一律不受影响（AC-01、AC-02）。
2. **插入用宿主原子接口。** `inputActions.captureInsertion()` 取 `{start,end,draftRev}`，`inputActions.insertText(text, span)` 返回 `false` 即草稿已变，此时只提示、不写入（AC-06）。只有接口缺失时才退回 `shell.actions.setDraft`。
3. **面板挂在 `conversation.input.overlay`，回退按钮挂在 `conversation.input.left`，管理页用 `sidebarRightTabs` + `sidebar.right.pane.tab`。** 不重写 Composer、不全局吞 Tab（`decisions/0002`）。
4. **存储用 `node:fs` 直接写 `$DSH_HOME/storages/prompt-palette/library.json`。** 该目录由 storage-json 的 root 推导而来，天然跨 Profile 共享（AC-12、AC-17、AC-18）；不引入 zod 与 storage-domain。写入走临时文件 + rename 原子替换。
5. **单写入方用 `library.lock`（`wx` 独占）。** 抢占失败且持有者 pid 存活则本进程只读并返回 409 `readonly`；库文件损坏同样进入只读，绝不覆盖（AC-16）。
6. **所有正文保存留历史。** `editBody` 追加新版本，旧版本保留；新版本 `prevEffective` 记录旧版本的“对我有效”，界面只在旧版本确实标记过时提示“修改前曾有效”（AC-09、AC-11）。

## 验收对应

| AC | 实现 | 证据 |
|---|---|---|
| AC-01 空草稿 Tab 打开、非空交还宿主 | `client.js` 的 Tab 固定输入观察 | 待运行验证（需安装） |
| AC-02 工具栏回退按钮 | `PromptButton` 注册在 `conversation.input.left` | 待运行验证 |
| AC-03 打开即搜索、方向键/Enter/Esc | `PaletteOverlay` 的 `onKeyDown` 与 `searchLocal` | `test/search.test.js`（7 项） |
| AC-04 Esc 关闭且草稿不变 | 关闭只改面板状态，不碰草稿 | 待运行验证 |
| AC-05 空闲/无结果提示 | `palette.empty`、`palette.noResult` | 待运行验证 |
| AC-06 插入时草稿已变须失败 | `captureInsertion` + `insertText` 返回 false 分支 | 待运行验证 |
| AC-07 插入后可继续编辑、不自动发送 | 仅 `insertText`/`setDraft`，无 `submit()` 调用 | 代码核对 |
| AC-08 插入后焦点回 Composer | `shellFor(sessionId)?.focus?.()` | 待运行验证 |
| AC-09 正文保存留历史 | `pushVersion` | `test/model.test.js` |
| AC-10 变体与默认变体 | `addVariant`、`setDefaultVariant`、唯一性校验 | `test/model.test.js` |
| AC-11 有效性绑定版本、恢复版本恢复标记 | `setEffective`、`restoreVersion`、`prevEffective` | `test/model.test.js`（4 项） |
| AC-12 同 DSH_HOME 跨 Profile 共享 | 库路径固定为 `$DSH_HOME/storages/prompt-palette` | `test/host.test.js`（路径断言） |
| AC-13 导入冲突跳过或另存 | `importEntries`（`skip`/`copy`） | `test/model.test.js` |
| AC-14 手动新建，不扫描历史 | 无历史读取代码 | 代码核对 |
| AC-15 显式导入导出 | `GET /export`、`importEntries` | `test/host.test.js` |
| AC-16 不安全并发明确失败或只读 | `library.lock` + 损坏库只读 | `test/host.test.js`（损坏库只读） |
| AC-17 干净 DSH_HOME 初始化空库 | `#reload` 缺文件返回 `emptyLibrary` | `test/host.test.js` |
| AC-18 已有库 + 新 Profile 不覆盖 | 只读既有文件、不重建 | 待多 Profile 运行验证 |
| AC-19/20 升级回退 | 版本字段 `schemaVersion` + `sanitizeLoadedLibrary` 拒绝未知版本 | `test/model.test.js`（非法格式/版本） |

## 验证结果

- `node --test`（项目根）：24 项全部通过（15 项模型、7 项搜索、2 项 host 接口）。
- `node --check client.js`、`node --check index.js`：语法通过。
- 尚未完成：把插件装进 `profiles/desktop` 并在真实 GUI 里跑 AC-01、02、04、05、06、07、08；这一步会改动 Profile，需要用户确认并重启 Harness。
- 未内置任何作者原文；`specs/changes/0001` 只保留非原文摘要。

## 未做

- 作者精选包的许可确认与内置（等用户确认再分发许可）。
- 首版之外的团队化、云同步、语义搜索、自动聚类、变量表单（规格明确不做）。
