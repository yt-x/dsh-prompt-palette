# dsh-prompt-palette

面向 DSH Desktop 内 Web GUI 的个人 Prompt 快捷面板：空 Composer 按 Tab 唤起，全键盘搜索与插入，右栏管理页维护条目、变体与版本。

## 安装

DSH Desktop 的 `desktop` Profile 由应用独占管理，命令行 `dsh plugin --profile desktop` 会被拒绝（`profile "desktop" is managed exclusively by the Electron application`），因此：

- **DSH Desktop 用户**：在应用内「设置 → 插件」里按包名 `dsh-prompt-palette` 安装，装完重启 Harness。
- **其他 Profile / 纯 CLI 环境**：`dsh plugin --profile <profile 名> add dsh-prompt-palette`。

两种方式都会把包登记进 Profile 的 `dsh.profile.bundles`，插件行由包内 `cordis.patch.yml` 插入，不需要手工编辑 Profile 配置。

| 场景 | 做法 |
|---|---|
| 存活检查 | `GET http://127.0.0.1:<port>/__prompt-palette/api/state` 返回 `{"ok":true,...}` |
| 升级 | 应用内插件页升级到 `dsh-prompt-palette@latest`（CLI 环境用 `dsh plugin --profile <name> add dsh-prompt-palette@latest`），再重启 |
| 回退 | 同上，指定 `dsh-prompt-palette@0.2.2`，再重启 |
| 卸载 | 应用内插件页移除，或 `dsh plugin --profile <name> remove dsh-prompt-palette`，再重启 |
| 本地开发 | `dsh plugin --profile <name> add <本仓库绝对路径>`，改源码后重启 |

库文件固定在 `$DSH_HOME/storages/prompt-palette/library.json`，不随插件目录或版本变化，升降级都不丢数据。数据不跨设备同步：新设备装好插件后，在管理页「导入」之前导出的 JSON 即可。

## 自检

项目根目录 `node --test`（模型、搜索、host 接口、多 Profile）与 `python tools/verify_docs.py .`（文档门禁）。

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

