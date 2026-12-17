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

库文件固定在 `$DSH_HOME/storages/prompt-palette/library.json`，不随插件目录或版本变化，升降级都不丢数据。跨设备可以手动导出/导入 JSON，也可以配置可选的云端同步（见下节）。

## 云端同步（可选）

两种后端，都是整库快照、手动触发：WebDAV（坚果云、Nextcloud、群晖等）与 GitHub Gist。管理页底部只显示一行状态，点「配置」展开表单。

### 坚果云 WebDAV

1. 坚果云「账户信息 → 安全选项 → 添加应用密码」，得到一串专用密码（不是登录密码）。
2. 管理页底部「云端同步 → 配置」：地址 `https://dav.jianguoyun.com/dav`，用户名填坚果云账号邮箱，密码填上一步的应用密码。
3. 「远端目录」填相对账号云端根目录的路径，默认 `dsh-prompt-palette`。实测坚果云的 WebDAV 根 `/dav/` 下会同时出现「我的坚果云」等文件夹，所以默认目录与它同级；想放进「我的坚果云」里就填 `我的坚果云/dsh-prompt-palette`。
4. 不需要手动建目录：首次同步会逐级创建。若账号没有建目录权限，先在坚果云里手动建好同名目录再填。
5. 同步完成后文件位置是「<远端目录>/library.json」，文件名固定，不含锁文件；在坚果云网页版按同样路径即可看到。

目录名可用中文和空格，路径会逐段做百分号编码。

### GitHub Gist

（0.2.9 新增，已有自动化测试，尚未真机验证。）

不需要文件夹，也不需要事先建文件：

1. 建 Token：classic token 勾选 `gist`；fine-grained token 选 Gists 的 read/write。
2. 「配置」里把同步方式切到 GitHub Gist，填入 Token，「Gist ID」留空。
3. 点「立即同步」：首次会创建一个 secret（私有）Gist，内含一个 `library.json`，内容是整库 JSON；新建的 Gist ID 会自动写回本机配置。
4. 想复用已有 Gist：把它的 ID 填进「Gist ID」。如果该 Gist 里还没有 `library.json`，首次同步会把本地库写进去。

两个后端都遵守同一套冲突规则：两侧都有改动时停下，只把本地备份成 `library.conflict-<时间戳>.json`，不覆盖任何一侧。

## 自检

项目根目录 `node --test`（模型、搜索、host 接口、多 Profile）与 `python tools/verify_docs.py .`（文档门禁）。

## 组成

| 文件 | 作用 |
|---|---|
| `index.js` | host 半区：Prompt 库文件存储、写锁与 `/__prompt-palette/api` 接口 |
| `client.js` | client 半区：Tab 面板、工具栏回退按钮、右栏管理页 |
| `lib/model.js` | 纯函数命令层（条目、变体、版本、有效性、导入） |
| `lib/search.js` | 加权模糊搜索（标题 > 变体名 > 场景 > 正文） |
| `lib/sync.js` | 同步配置校验与「上传/下载/冲突」判定 |
| `lib/sync-run.js` | 一次同步的编排：拉取、推送、冲突副本 |
| `lib/webdav.js`、`lib/gist.js` | 两个同步后端的传输实现 |

## 文档导航

| 主题 | 覆盖什么 | 链接 |
|---|---|---|
| 当前规格 | 产品行为、边界和验收条件 | `specs/current.md` |
| 本轮变更 | 实现范围、关键决策与验收对应 | `specs/changes/0002-implement-palette.md` |
| 初始方案 | 需求收敛与首轮设计 | `specs/changes/0001-tab-first-prompt-palette.md` |
| 项目进度 | 当前事实、下一步和阻塞 | `TODO.md` |
| 项目规则 | 文档归属、规格入口和交付登记 | `AGENTS.md` |
| 术语 | 项目词条与待确认表达 | `CONTEXT.md` |

