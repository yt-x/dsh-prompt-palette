# dsh-prompt-palette

面向 DSH Desktop 内 Web GUI 的个人 Prompt 快捷面板：空 Composer 按 Tab 唤起，全键盘搜索与插入，右栏管理页维护条目、变体与版本。

## 怎么跑

本插件是 `@local` 本地插件，无构建步骤，源码即产物。当前版本 `0.2.0`。

1. 安装（复制到当前 Profile 并登记）：
   - 目录：`%APPDATA%\dsh-desktop\harness\profiles\<profile>\node_modules\@local\dsh-prompt-palette`
   - 在同一个 Profile 的 `cordis.patch.yml` 追加：
     ```yaml
     - insert:
         - id: prompt-palette
           name: '@local/dsh-prompt-palette'
     ```
2. 重启 Harness 后生效。存活检查：`GET http://127.0.0.1:<port>/__prompt-palette/api/state` 返回 `{"ok":true,...}`。
3. 自检：项目根目录 `node --test`（模型、搜索、host 接口）与 `python tools/verify_docs.py .`（文档门禁）。
4. 升级：整目录替换后重启；库文件在 `$DSH_HOME/storages/prompt-palette/library.json`，不随插件目录变化。
5. 回退：删除 Profile `node_modules/@local/dsh-prompt-palette` 与 `cordis.patch.yml` 中对应 insert 行，重启；需要恢复数据时先导出，再在确认后的空库上导入。

## 组成

| 文件 | 作用 |
|---|---|
| `index.js` | host 半区：Prompt 库文件存储、写锁与 `/__prompt-palette/api` 接口 |
| `client.js` | client 半区：Tab 面板、工具栏回退按钮、右栏管理页 |
| `lib/model.js` | 纯函数命令层（条目、变体、版本、有效性、导入） |
| `lib/search.js` | 加权模糊搜索（标题 > 变体名 > 场景 > 正文） |

## 文档导航

| 主题 | 覆盖什么 | 链接 |
|---|---|---|
| 当前规格 | 产品行为、边界和验收条件 | `specs/current.md` |
| 本轮变更 | 实现范围、关键决策与验收对应 | `specs/changes/0002-implement-palette.md` |
| 初始方案 | 需求收敛与首轮设计 | `specs/changes/0001-tab-first-prompt-palette.md` |
| 项目进度 | 当前事实、下一步和阻塞 | `TODO.md` |
| 项目规则 | 文档归属、规格入口和交付登记 | `AGENTS.md` |
| 术语 | 项目词条与待确认表达 | `CONTEXT.md` |

