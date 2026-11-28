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
7. **本地 HTTP 接口只接受同源 + `application/json`。** 带 `Origin` 且与 `Host` 不一致直接 403；`POST /command` 的 `Content-Type` 不是 `application/json` 返回 415。原因：面板接口不校验来源时，任意网页可用 `text/plain` 简单请求绕开预检改写本机 Prompt 库；宿主页面本身需要令牌，插件路由不继承该保护。
8. **面板用 `createPortal` 挂到 `document.body`，位置按 Composer 容器实测矩形计算。** 首次 GUI 验收反馈“面板弹出但位置/样式异常”，原因是插槽祖先可能带 transform/overflow，`position:fixed` 会被拉回祖先坐标系；改为 portal + `fixed` + `maxHeight` 上限，并优先取 `[data-composer-seat]`、回退 `[data-conversation-region="composer"]`。
9. **管理页导入导出改为页面内交互。** 导出用 `fetch` + Blob 下载并提示条数（原先 `<a target=_blank>` 会直接把 JSON 开在新标签页，用户看到“导出异常”）；导入冲突策略改为工具条上的下拉选择（跳过/另存副本），不再依赖 `window.confirm`；新增“下载导入模板”按钮，空库时给出可执行提示。

## 验收对应

| AC | 实现 | 证据 |
|---|---|---|
| AC-01 空草稿 Tab 打开、非空交还宿主 | `client.js` 的 Tab 固定输入观察 | GUI 实测通过（用户 2026-11-24 确认第 1 项：空草稿弹出、有文字时按 Tab 不弹） |
| AC-02 工具栏回退按钮 | `PromptButton` 注册在 `conversation.input.left` | GUI 实测通过（同日第 2 项） |
| AC-03 打开即搜索、方向键/Enter/Esc | `PaletteOverlay` 的 `onKeyDown` 与 `searchLocal` | `test/search.test.js`（7 项）+ GUI 实测通过（第 3 项：实时过滤、高亮、Enter 插入） |
| AC-04 Esc 关闭且草稿不变 | 关闭只改面板状态，不碰草稿 | GUI 实测通过（第 4 项：关闭后草稿一字不变） |
| AC-05 空闲/无结果提示 | `palette.empty`、`palette.noResult` | GUI 实测通过（第 5 项含空库提示；无结果提示同路径渲染） |
| AC-06 插入时草稿已变须失败 | `captureInsertion` + `insertText` 返回 false 分支 | 代码核对 + `insertText` 返回 false 分支单测；GUI 无法人工构造 draftRev 漂移，未作目视验证 |
| AC-07 插入后可继续编辑、不自动发送 | 仅 `insertText`/`setDraft`，无 `submit()` 调用 | 代码核对 + GUI 实测通过（第 3 项：未自动发送、可继续编辑） |
| AC-08 插入后焦点回 Composer | `shellFor(sessionId)?.focus?.()` | GUI 实测通过（第 3 项：光标落在插入文本末尾） |
| AC-09 正文保存留历史 | `pushVersion` | `test/model.test.js` |
| AC-10 变体与默认变体 | `addVariant`、`setDefaultVariant`、唯一性校验 | `test/model.test.js` |
| AC-11 有效性绑定版本、恢复版本恢复标记 | `setEffective`、`restoreVersion`、`prevEffective` | `test/model.test.js`（4 项） |
| AC-12 同 DSH_HOME 跨 Profile 共享 | 库路径固定为 `$DSH_HOME/storages/prompt-palette` | `test/host.test.js`（路径断言） |
| AC-13 导入冲突跳过或另存 | `importEntries`（`skip`/`copy`） | `test/model.test.js` |
| AC-14 手动新建，不扫描历史 | 无历史读取代码 | 代码核对 |
| AC-15 显式导入导出 | `GET /export`、`importEntries` | `test/host.test.js` |
| AC-16 不安全并发明确失败或只读 | `library.lock` + 损坏库只读 | `test/host.test.js`（损坏库只读） |
| AC-17 干净 DSH_HOME 初始化空库 | `#reload` 缺文件返回 `emptyLibrary` | `test/host.test.js` |
| AC-18 已有库 + 新 Profile 不覆盖 | 只读既有文件、不重建 | `test/multiprofile.test.js`（两个独立进程同一 DSH_HOME：A 写入 rev1 后 B 读到同一 rev1 条目且文件字节不变）+ 真实库跨进程只读复核（rev 5、1 条、文件哈希不变） |
| AC-19/20 升级回退 | 版本字段 `schemaVersion` + `sanitizeLoadedLibrary` 拒绝未知版本 | `test/model.test.js`（非法格式/版本） |

## 验证结果

- `node --test`（项目根）：26 项全部通过（15 项模型、7 项搜索、2 项 host 接口、1 项同源/JSON 守卫、1 项多 Profile 共享）。
- `node --check client.js`、`node --check index.js`：语法通过。
- 已安装到 `profiles/desktop/node_modules/@local/dsh-prompt-palette`（6 个运行时文件 SHA-256 与源目录一致），并在该 Profile `cordis.patch.yml` 追加 `insert: prompt-palette`（改动前备份）。用户重启 Harness 后 host 半区确认加载。
- 真实接口验收（`http://127.0.0.1:2404/__prompt-palette/api`，executed）：
  - `GET /state` → 200，`ok:true`、`rev:0`、`entries:[]`、`readonly:false`（AC-17 干净 DSH_HOME 初始化空库）。
  - `POST /command createEntry` → 200 `rev:1`；随后 `GET /state` 显示 1 条、正文 7 字（创建与持久化）。
  - `POST /command deleteEntry`（带 `baseRev`）→ 200 `rev:2`、条目清空；用旧 `baseRev:0` 重放 → 409 `conflict`（AC-16 冲突不静默覆盖）。
  - `GET /export` → 200，`schemaVersion:1`、`entries:1`（AC-15 导出）。
  - 落盘位置确认：`C:\Users\xytcs\AppData\Roaming\dsh-desktop\harness\storages\prompt-palette\library.json`，当时为 `rev:2`、空 `entries`；后续 GUI 验收写入后为 `rev:5`、1 条（AC-12 路径）。
  - 加固后本机进程实测（2026-11-24，`http://127.0.0.1:13717/__prompt-palette/api`）：`GET /state` 200；带 `Origin: http://evil.example` 的 `GET /state` 403 `forbidden-origin`；`POST /command` 用 `Content-Type: text/plain` 415 `unsupported-media-type`；同源 JSON 的 `POST /command` 收到空命令返回 400（校验生效）。
- GUI 目视验收（用户在本机 Web GUI 实测，2026-11-24，5 项全部通过）：空草稿 Tab 弹出且非空草稿不劫持（AC-01）、工具栏按钮回退（AC-02）、搜索过滤与方向键/Enter 插入且不自动发送、可继续编辑（AC-03/07）、插入后光标落在文本末尾（AC-08）、Esc 关闭且草稿不变（AC-04）、空库与无结果提示可见（AC-05）、管理页导出/模板/导入各步骤可用（AC-13/15 的界面侧）。
- 多 Profile 共享（AC-18，executed）：`test/multiprofile.test.js` 用两个独立进程指向同一临时 DSH_HOME，A 写入 `rev:1` 后 B 打开读到同一条目、`rev` 仍为 1、库文件字节完全不变；对真实库 `C:\Users\xytcs\AppData\Roaming\dsh-desktop\harness\storages\prompt-palette\library.json` 另起进程复核，读到 `rev:5`、1 条、哈希不变，并因宿主持有 `library.lock` 正确进入只读。
- AC-06 的目视复现不具备人工构造条件，以代码核对与 `insertText` 返回 false 分支单测结案（`not-run` 项已清零）。
- 未内置任何作者原文；`specs/changes/0001` 只保留非原文摘要。

## 升级与回退实测

- 版本从 `0.1.0` 升到 `0.2.0`，按 README 第 4、5 步在真实 Profile 实测（2026-11-24，executed，备份 `%TEMP%\pp-0.1.0-backup`）：
  - 升级（整目录替换）：安装副本 `package.json` 读回 `version=0.2.0`，独立进程读到库 `rev:5`、1 条，库文件哈希 `6F1F06262BE60F4F` 不变。
  - 回退（覆盖回 0.1.0 备份）：版本读回 `0.1.0`，库仍 `rev:5`、1 条，哈希同值——插件目录替换不影响库文件。
  - 再升级到 `0.2.0`：版本与库状态同上，证明往返可重复。
- 结论：库文件与插件目录解耦，升级/回退不迁移、不重写数据；`schemaVersion` 由 `sanitizeLoadedLibrary` 校验，未知版本进入只读保护而不是静默改写（AC-19、AC-20）。

## 发布与分发

- 包名 `dsh-prompt-palette`（去掉 `@local/` 前缀与 `private`，`license: MIT`），当前版本 `0.2.3`。
- npm：`0.2.0`、`0.2.1`、`0.2.2` 均已发布（`0.2.3` 为深色主题适配），发布需账号 2FA，非交互 `npm publish` 报 `EOTP`，由用户在本机手动执行完成。
- GitHub：https://github.com/yt-x/dsh-prompt-palette （公开），`main` 与 tag `v0.2.0`、`v0.2.1`、`v0.2.2`、`v0.2.3` 已推送。`0.2.1` 仅为修正 `repository`/`homepage`（GitHub 账号 `yt-x`，与 npm 账号 `sgldbhxs` 不同；`0.2.0` 元数据写错且已发布不可改）。
- 安装入口：`desktop` Profile 由 Electron 应用独占，CLI `dsh plugin --profile desktop ...` 直接报 `error: profile "desktop" is managed exclusively by the Electron application`（`bin.js` 的 `rejectElectronProfile` 按 profile 名硬拒绝）。DSH Desktop 走应用内「设置 → 插件」按包名安装；其他 Profile / 纯 CLI 环境用 `dsh plugin --profile <name> add dsh-prompt-palette`。README 已按此改写。
- 迁移实测（2026-11-28，executed）：删除 `$DSH_HOME\profiles\desktop\cordis.patch.yml` 末尾手工 insert 三行（566 → 563 行，备份 `%TEMP%\cordis.patch.yml.bak-migrate-*`），删除 `node_modules\@local\dsh-prompt-palette`，改用 `dsh-prompt-palette@0.2.2` 的 npm 实体安装。
- 安装机制结论（三轮实测）：desktop 应用启动时会用自身的已启用插件清单重写 `dsh.profile.bundles`，经 `runPlugin` 写入的 bundle 条目在下次启动即被删除；只用 `cordis.patch.yml` 的 `- insert:` 指向该包同样不加载（配置能解析、按包名能解析出 `index.js`，但 host `apply` 未执行、无 `library.lock`、接口 404）。唯一生效路径是应用内插件管理器安装/启用。安装后实测：`dsh.profile.bundles` 含 `dsh-prompt-palette`、`dependencies` 为 `0.2.2`、`GET /__prompt-palette/api/state` 200（`rev:14`、11 条、`readonly:false`）、`GET /export` 200、跨站 `Origin` 403、`library.lock` 存在。
- 迁移未产生 `.generations/live` 投影条目（其余第三方插件各有一条），但应用内安装后客户端与 host 半区均正常加载，故不再视为阻塞。

## 0.2.2 启动崩溃修复

- 现象：改名为 `dsh-prompt-palette` 后重启 Harness 直接崩溃，`%APPDATA%\dsh-desktop\logs\crash-2026-11-27T16-59-14-181Z-web-boot.log` 记录 `Uncaught Error: client-modules: duplicate factory registration for "@local/dsh-prompt-palette"` 与 `client-modules: dsh-prompt-palette import failed`。
- 原因：`client.js` 的 `__ModuleLoader__.load({ id })` 仍是 `@local/dsh-prompt-palette`，与包名不一致；client-modules 按包名登记工厂，id 不符导致同一工厂被重复注册并抛错。
- 修复：`client.js` 模块 id 与侧栏 tab id 改为 `dsh-prompt-palette`；新增 `test/client-id.test.js` 断言模块 id 必须等于 `package.json` 的 `name`，并禁止 `id: '@local/` 前缀。`node --test` 28 项通过。

## 0.2.3 深色主题适配

- 现象：黑夜模式下「Prompt 管理」页几乎全黑，条目、正文和按钮均不可读（用户 2026-11-28 截图）。
- 原因：`client.js` 的样式表把颜色写死为浅色值，且引用了宿主并不存在的 `--dsh-surface` / `--dsh-text` 变量，`var(--dsh-text, #1b1b1f)` 恒回退到近黑文字；宿主实际主题变量是 `--dsw-alias-*`（定义在 `@deepseek-ai/dsh-client-ui-theme` 的 `body` 上，暗色由 `body[data-ds-dark-theme]` 覆盖）。
- 修复：整张样式表改用 `var(--dsw-alias-<token>, <浅色回退>)`，覆盖面板底/字、输入框、选中行、徽标、按钮、分隔线、历史版本行与焦点环；`.pp-manager` 文字色改为 `--dsw-alias-label-primary`；新增 `:focus-visible` 焦点环与 `--primary` 按钮 hover 态。
- 验证：`node --check client.js` 通过、`node --test` 28 项通过；用户在黑夜模式下目视确认「目前来看是 ok 了」（2026-11-28）。

## 未做

- 作者精选包的许可确认与内置（等用户确认再分发许可）。
- 首版之外的团队化、云同步、语义搜索、自动聚类、变量表单（规格明确不做）。


