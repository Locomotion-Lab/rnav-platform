# RNAV Platform 项目状态与交接手册

## 2026-12-21 依赖安全修复上线（`82b0b27`）

移除未使用的 csv-parse，更新 cross-spawn 至 7.1.2、semver 至 7.8.6 和 6.3.2，通过 typescript-eslint 8.76.0 将受影响的 minimatch 升至 11.0.19。GitHub Dependabot #7、#38、#39、#40、#41、#42、#44 均已标记 fixed，发布时开放告警为零。

全量与生产依赖 npm audit 均为零，375 项测试、Lint、API 契约和构建通过。生产 Web 和 Backend 已重启并核实运行目录，两端 semver 均为 7.8.6。官网、助手入口和头像返回 200，匿名会话请求返回 401。数据库未变更，保留 `a314377` 供回滚。


## 2026-12-20 小砺 2.0 联合发布（`a314377`）

个人会话、只读工具调度、长文检索、公开研究方向、代码复制和[小砺形象](XIAOLI.md)已上线。已应用迁移 051，旧版 `90274b7` 保留供应用回滚。设备借用与课题组服务器继续暂缓。

375 项测试、Lint、契约和构建通过。Chrome 在独立数据库用测试账号验证真实登录、头像、会话保存和刷新。发布目录内独立调用语雀与 DeepSeek 验证 RUAV 手册问答，返回 4 个来源，引用编号有效。公网三份图片与源码一致，匿名会话请求返回 401。未使用生产成员身份登录。

## 2026-12-20 小砺检索与会话验收（发布前验证）

- 通过服务器只读查询 RUAV、RealSense、ROS、Mid-360、Jetson。五组原问句和规划查询均有匹配。每个关键词取前两篇，去重后 9 篇，其中 5 篇超过 1800 字。仅统计文中实际存在的安装、配置、启动、标定、驱动、报错、故障、排查、接线，共 27 个文档与词的组合。
- 使用主题词和单个操作词选段。原先截取开头 1200 字覆盖 8 项，1800 字滑窗覆盖 21 项，提升操作词权重后覆盖 27 项。该样本用于调优，未评估生成答案正确率。语雀正文未发送给模型。
- 本地 Chrome 使用模拟身份、合成回答、真实 Next.js 代理与 Express 会话路由和独立 PostgreSQL，验证流式显示、引用地址、刷新、改名、新建、切换、中止、390 像素宽度无横向溢出和删除。374 项测试通过。后续联合发布结果见上。

## 2026-12-20 小砺只读工具调度与语雀检索（发布前验证）

DeepSeek 先从授权工具中选择语雀、设备与平台、成员资料，每种工具最多调用一次。规划失败或无有效调用时恢复原有多源检索。语雀可在无结果时按型号重试一次，从前两篇文档中选择相关片段，保留代码换行。界面显示当前检索阶段。

通过服务器的 DeepSeek 配置实测三条合成问题的工具选择与话题切换，未读取真实业务资料。检索与会话验收结果见上节。设备借用与课题组服务器均未接入。

## 2026-12-20 小砺个人会话（已上线）

控制台在回答完成后自动保存问答与来源链接，支持切换、重命名、删除和刷新恢复。会话按本人账号隔离，含设备或平台来源的会话要求保留设备读取权限。服务端从最近三轮生成追问上下文，旧客户端不传 conversation 时仍按无状态请求处理。

已备份数据库并执行 `051_assistant_conversations.sql`。该迁移新增会话和问答表，不修改设备业务表。浏览器仅在当前标签页记住会话 ID，数据库记录保留至用户删除对话或账号被删除。

## 2026-12-20 小砺 2.0 首批功能已上线（`90274b7`）

首批实现流式回答、停止生成、Markdown 与来源链接，以及含英文型号的简单追问检索。保留原 JSON 接口和只读权限。后续推进语雀检索评测。

课题组服务器升级完成后再接入 RNAV 和小砺。设备借用仅保留计划，待设备管理系统全面更新、统计口径确定后再设计接入。当前不扩展借还查询、办理或统计。


> 这是当前项目的长期状态文档。后续每次开发、测试、部署、回滚或生产审计都要更新本文件的“当前状态”“变更日志”和“下一步计划”。如果本文档与代码、生产事实冲突，先以实际代码和只读生产检查为准，再在同一工作中修正文档。

最后更新：2026-12-21

## 1. 当前结论

RNAV 目前采用腾讯云单节点、双域名、前后端独立运行的架构。Mac mini 双节点方案已经停止，Mac 只承担开发和隔离演练。

- 官网入口为 `https://r-navigation.com`。
- 内部控制台入口为 `https://console.r-navigation.com`。
- 官网展示研究方向、实验平台、公开设备、成员、新闻和联系方式。
- 控制台管理官网内容、研究方向、成员账号、设备、媒体和发布快照。
- 论文库、论文同步、采购业务、Monitor 业务已从活动产品中移除。
- 历史数据库表、历史论文数据、历史 COS 对象和迁移文件暂时保留，等待独立归档方案。
- 小砺第一版已于 2026-12-15 上线生产（`57bd4e8`），支持只读多源检索问答（语雀 `liesmars-motion.yuque.com` 只读知识库 + 设备与平台台账 + 成员公开资料 + DeepSeek `deepseek-chat`）；同日上线控制台圆角样式与小砺气泡 UI 优化（`ba3b1cc`）。

当前唯一活跃分支是 `main`，历史阶段分支 `codex/*` 已全部合并归档并清理。生产环境 `/srv/rnav/current` 当前运行 `/srv/rnav/releases/82b0b27`（迁移至 `051`）。

## 2. 代码与环境入口

### 仓库

- GitHub 仓库：`Locomotion-Lab/rnav-platform`
- Monorepo 根目录：`/Users/aaron/Projects/rnav-platform`
- 当前活跃分支：`main`
- 生产发布基线：`82b0b27`
- 当前开发提交：见 `git log -1`
- Git 工作区要求：开始工作先执行 `git status -sb`，结束时必须保持工作区干净并推送分支。

### 主要目录

| 目录 | 责任 |
| --- | --- |
| `apps/web` | Next.js 官网、控制台页面、公开快照读取、BFF 转发 |
| `server` | Express API、认证、权限、成员、设备、媒体、发布和数据库访问 |
| `packages/publication` | 公开快照格式、签名、校验和媒体清单 |
| `server/db/migrations` | PostgreSQL 迁移，必须只增量修改 |
| `deploy` | Docker、systemd、Nginx 和云部署模板 |
| `scripts/ops` | 隔离演练、备份、恢复和操作检查 |
| `docs/architecture` | 架构、上线、回滚和历史方案 |

### 本地常用命令

```bash
npm ci
npm test
npm run lint
npm run build
npm run api:check
npm run db:migrate
npx tsx scripts/ops/smoke-member-directory.ts
```

本地数据库、Session secret、COS 凭证和生产环境变量必须使用独立值。禁止复制生产 `.env`、数据库导出或私有文件到 Git。

## 3. 运行架构与连接关系

```text
浏览器
  ├─ r-navigation.com
  │    └─ Nginx → rnav-web:13000 → Next.js 公开页面
  │                         └─ /api/public/* → 已签名公开快照
  │
  └─ console.r-navigation.com
       └─ Nginx → rnav-web:13000 → Next.js 控制台与 BFF
                              └─ 内部 API → rnav-backend:14090
                                             ├─ Session、账号、权限
                                             ├─ 成员与公开资料
                                             ├─ 设备与平台台账
                                             ├─ 媒体与文件
                                             └─ PostgreSQL + COS
```

生产服务只绑定本机回环地址。PostgreSQL、Express 和 Next.js 不直接对公网开放，公网请求经过 Nginx、域名路由、Session、Origin 和权限检查。

### 两套数据读取路径

内部控制台读取 PostgreSQL 和内部媒体。官网读取 `/srv/rnav_public` 中最近激活的签名快照及快照媒体副本。官网不会因为 Mac、数据库内部服务或后台任务暂时不可用而暴露内部数据。

公开发布流程是：

```text
控制台修改数据库
  → 管理员预览
  → prepare 生成快照
  → 校验字段白名单和媒体完整性
  → approve 签名
  → activate 原子切换 current
  → 官网只读新版本
```

设备的 `publicProfile.publicVisible=true` 只代表它符合公开发布条件。它还必须出现在已发布快照中，才会真正出现在官网。研究方向关联的 `facilityIds` 在生成快照时会再次与当前可公开的平台和设备核对，已撤下或退役的目标会被过滤。

## 4. 功能边界

### 已上线或已完成的核心功能

| 功能 | 当前状态 | 关键代码 |
| --- | --- | --- |
| 双域名与独立 Web/Backend | 已上线 | `apps/web`, `server`, `deploy/nginx` |
| 成员目录与成员详情 | 已上线 | `apps/web/features/console/members`, `server/services/account` |
| 管理员/成员简化权限 | 已上线 | `server/middleware`, `server/services/user-admin` |
| 设备与实验平台台账 | 已上线基础能力 | `server/services/lab-assets`, `apps/web/features/console/lab-assets` |
| 公开快照和媒体发布 | 已上线 | `server/services/public-site/publication.ts`, `packages/publication` |
| 媒体引用计数和回收 | 已上线 | `048_media_lifecycle.sql`, `rnav-media-cleanup.timer` |
| 研究方向管理 | 已上线 | `DirectionsEditor.tsx`, `DirectionsPage.tsx` |
| 研究方向关联平台/设备 | 已上线 | `FacilityLinks.tsx`, `facilityIds` |
| 设备说明书和语雀教程链接 | 已上线 | `049_asset_guides.sql`, `AssetWorkbench.tsx` |
| 设备申请记录与借还闭环 | 已上线 | `050_asset_lifecycle_closure.sql`, `labAssetsService.ts`, `AssetWorkbench.tsx` |
| 设备维修履历与附件 | 已上线 | `050_asset_lifecycle_closure.sql`, `AssetMaintenancePanel.tsx` |
| 设备状态变更与操作审计查询 | 已上线 | `GET /api/lab-assets/audit-logs`, `AssetAuditPanel.tsx` |
| 小砺 2.0（会话、只读工具、语雀和 DeepSeek） | 已上线 | `server/services/assistant/*`, `AssistantConsole.tsx` |

### 已移除的活动模块

- Procurement 采购业务页面、API、业务服务和后台任务已移除。历史表和标准件资料暂不删除，标准件计划导入语雀知识库。
- Monitor 实时监控页面、API、WebSocket、遥测和告警活动代码已移除。历史表和历史数据暂不删除。
- Paper library、OpenAlex、Crossref、学术同步、作者归属审核已移除。旧 `/research` 地址跳转到 `/directions`，历史数据和迁移文件保留。

如果未来要清理历史表或 COS 对象，必须先做引用盘点、备份、隔离恢复验证，并取得单独授权。

## 5. 数据模型和权限关系

### 成员和账号

账号角色只有管理员和普通成员。成员在组身份是老师或学生。学位身份支持博士、硕士、本科的多个值。成员状态是当前成员或校友。管理员可以管理任意成员资料和账号角色，但系统必须保留至少一个有效管理员。

官网只读取成员明确允许公开的字段。账号登录信息、内部权限、维护记录、内部链接和私有媒体不进入快照。

### 设备和平台

```text
lab_platform_types
  └─ lab_platforms
       ├─ lab_platform_public_profiles
       ├─ lab_platform_specs
       └─ lab_assets.current_platform_id

lab_assets
  ├─ lab_asset_public_profiles
  ├─ lab_asset_specs
  ├─ lab_asset_usage_requests
  ├─ media_assets.image_asset_id
  └─ manual_url / tutorial_url
```

设备内部字段包括厂商序列号、状态、存放位置、借用信息、维护负责人和申请记录。公开投影只允许公开标题、描述、图片、公开参数和允许展示的组件。

### 小砺权限边界

当前设备助手接口只读。普通成员必须先通过 `console.access`，再具有设备读取权限。管理员可以获得未来操作工具的资格，但当前 `writeToolsEnabled=false`。任何未来的新增、修改、清理和删除工具都必须由业务 API 重新校验管理员身份、目标权限、输入范围和审计日志，不能让 Agent 直接访问 PostgreSQL。

## 6. 当前未上线内容

生产迁移已至 `051`。课题组服务器和设备借用工具仍按计划暂缓。

## 7. 生产环境事实与操作边界

生产机器通过 SSH 别名 `rnav` 管理。此前已确认的关键位置如下，后续操作前仍应只读复核。

| 项目 | 位置或服务 |
| --- | --- |
| 应用发布目录 | `/srv/rnav/releases/<commit>` |
| 当前应用链接 | `/srv/rnav/current` |
| 公开快照根目录 | `/srv/rnav_public` |
| Backend 环境 | `/etc/rnav/backend.env`，root-only |
| Web 环境 | `/etc/rnav/web.env`，root-only |
| Backend | `rnav-backend.service`，回环 `14090` |
| Web | `rnav-web.service`，回环 `13000` |
| 数据库 | 本机 PostgreSQL `rnav_platform` |
| 媒体清理 | `rnav-media-cleanup.timer` |

当前生产切换要求：

- 可以自主执行本地代码、分支、测试、隔离数据库和文档操作。
- 生产只读 SSH 检查可以自主执行。
- 生产数据库迁移、生产部署、服务重启、Nginx 修改、公开快照激活、COS 删除、历史数据清理都必须确认具体方案后执行。
- 生产操作必须先保存应用指针、快照指针、数据库备份、校验和与回滚位置。
- 任何日志、报告和提交都不得包含密码、Token、私钥、完整环境变量或私有文件内容。

## 8. 交接给任意 Agent 的标准流程

新 Agent 开始工作时按以下顺序执行。

```bash
git status -sb
git branch --show-current
git log -5 --oneline
sed -n '1,260p' docs/PROJECT_STATUS.md
sed -n '1,220p' docs/architecture/PROGRESS.md
```

然后确认：

1. 当前任务属于官网、控制台、Backend、数据库、发布还是运维。
2. 相关模块和公开/内部数据边界。
3. 当前分支是否包含待上线迁移。
4. 是否需要生产写入授权。
5. 是否有未提交的前置变更。不要覆盖其他 Agent 的工作区改动。

完成工作时必须：

1. 添加或更新测试。
2. 运行与改动范围匹配的测试、Lint、构建和 API 契约检查。
3. 更新本文件的当前状态、风险、下一步和变更日志。
4. 更新 `docs/architecture/PROGRESS.md` 的阶段记录。
5. 提交清晰的 Git commit，并推送当前开发分支。
6. 汇报“本次完成”“验证结果”“尚未完成”“是否上线生产”。

## 9. 下一步计划

### P1 数据与运维

- 备份 PostgreSQL、媒体和快照并建立异地备份目标、加密传输与定期恢复验证。
- 盘点服务器旧发布目录（`/srv/rnav/releases/*`）、冗余备份、历史 `/srv/rnav` 旧仓库与无用 `node_modules`。
- 规划历史采购、监控、论文数据表及 COS 对象的归档与清理方案（需先盘点、备份与单独授权）。

### P2 云服务器远程使用

- 先盘点服务器、账号、资源和现有 SSH/远程服务。
- 设计成员可见资源、申请审批、运行记录和安全边界。
- 单独的远程执行服务不直接复用数据库超级权限。

### P2 小砺后续演进

- 在现有只读多源检索（语雀 + 设备/平台 + 成员公开资料 + DeepSeek）基础上，若引入管理员写操作工具，必须先做预览、二次确认、业务 API 权限复核与审计日志。

## 10. 风险和当前阻塞

- 公开设备目前数量有限，研究方向关联功能需要管理员先建立公开资料并发布快照。
- PostgreSQL 客户端仍有已知并发查询弃用提示，升级 pg 版本前应单独处理。
- 历史采购、监控、论文表和 COS 对象仍占用存储，不能因为业务下线就直接删除。
- 异地备份目标尚未确定，因此只完成本地备份与恢复脚本，未执行远端写入。

## 11. 变更日志模板

后续每次工作在本节最前面追加一条，保留旧记录。

```text
### YYYY-MM-DD Agent/分支/提交

- 完成：
- 代码和文档：
- 验证：
- 生产操作：无 / 只读 / 已获明确授权并完成（说明范围）
- 未完成或风险：
- 下一步：
```

### 2026-12-20 小砺 2.0 联合上线

- 备份位于服务器 `/var/backups/rnav-release-a314377/before051.dump` 与本机 `~/Backups/rnav/2026-12-20-a314377/`，SHA-256 校验一致。本机临时 PostgreSQL 恢复后演练迁移成功。
- 生产执行 051 后切换至 a314377，重启 Web 和 Backend，确认进程目录和数据库健康。回滚应用可切回 90274b7，保留新表及会话数据。
- 后续按真实反馈评估检索质量。服务器升级和设备管理改版完成前不扩展相关工具。

### 2026-12-20 个人会话管理

本地实现会话 API、界面和迁移 051。隔离 PostgreSQL 验证账号隔离、并发版本检查、权限收回、删除级联和同源校验。下一步进行登录态浏览器验收。

### 2026-12-20 小砺流式问答上线

- 部署 `90274b7`，重启 Web 和 Backend，保留 `ba3b1cc` 供回滚。无数据库迁移或环境变更。
- 369 项测试通过。生产健康检查正常，使用隔离身份和合成问题在发布目录实测 DeepSeek，35 个片段与最终回答一致。尚未做登录态浏览器验收。

### 2026-12-15 main / 分支归并与三端同步

- 完成：将 `main` 快进更新至最新提交 `ba3b1cc` 并切换为唯一活跃分支；清理本地与 GitHub 上 9 个已完全合并的历史 `codex/*` 阶段分支；同步更新云服务器 `/srv/rnav_platform` 远端地址（`Locomotion-Lab/rnav-platform.git`）并快进拉取 `main` 与清理过期远端跟踪分支。
- 代码和文档：更新 `docs/PROJECT_STATUS.md` 与 `docs/architecture/PROGRESS.md`，校准生产基线（`ba3b1cc`）、活跃分支（`main`）及已上线状态。
- 验证：确认本地、GitHub 与云服务器 `/srv/rnav_platform` 均仅保留 `main` 且提交一致；只读复核生产 `/srv/rnav/current` 指向 `/srv/rnav/releases/ba3b1cc` 且 `rnav-backend.service` / `rnav-web.service` 均为 `active`。
- 生产操作：未改动生产运行目录 `/srv/rnav/current`、数据库、环境文件或运行中服务；仅同步空闲源码仓库 `/srv/rnav_platform` 至 `main`。
- 未完成或风险：服务器旧发布目录与历史仓库 `/srv/rnav/.git` 保持原样，留待后续运维盘点后按方案清理。
- 下一步：P1 数据备份与服务器冗余清理，P2 云服务器远程使用。

### 2026-12-15 codex/direction-facilities / 小砺第一版上线 57bd4e8

- 完成：精简小砺模型接入为 DeepSeek（移除 Vertex AI / Google AI Studio 冗余代码），在生产 `/etc/rnav/backend.env` 安全写入 `YUQUE_*` 与 `DEEPSEEK_*` 环境变量（原文件备份于 `/var/backups/rnav-release-1846fb3/backend.env.pre-xiaoli`），构建并切换 `/srv/rnav/current` 至 `57bd4e8`，重启 `rnav-backend.service` 与 `rnav-web.service`。
- 验证：全量测试 367 项通过，DeepSeek 实测连通通过，生产热检查官网 200、控制台登录 200、`/api/assistant/capabilities` 匿名 401、`/api/assistant/chat` 匿名 403、`/api/health` 200，服务日志无报错。
- 生产操作：已获明确授权完成 `57bd4e8` 上线与服务端环境变量配置（无数据库迁移）。
- 下一步：P2 云服务器远程使用、历史数据归档与定期备份策略。

### 2026-12-15 codex/direction-facilities / 生产上线 1846fb3 & 小砺第一版开发

- 完成：
  1. 生产上线 `1846fb3`：服务器备份 PostgreSQL 到 `/var/backups/rnav-release-1846fb3` 并同步拷贝到本机 `~/Backups/rnav/2026-12-15-1846fb3/`（SHA-256 一致）；以 `postgres` 迁移账户应用 `049_asset_guides.sql` 和 `050_asset_lifecycle_closure.sql` 并授予 `rnav_platform_app` 新表权限；原子切换 `/srv/rnav/current` 并重启 `rnav-backend.service` / `rnav-web.service`。
  2. 小砺第一版开发完成：实现语雀只读客户端（`liesmars-motion.yuque.com`，过滤个人工作区）、Vertex AI 原生客户端（JWT + OAuth2 + `generateContent`，未配置凭证时自动降级检索摘要）、多源只读检索编排、BFF 代理与 `/console/assistant` 对话工作台。
- 验证：
  1. 生产热检查：官网首页/方向/平台/团队 200，控制台登录 200，匿名访问 `/api/lab-assets/audit-logs` 401，后端健康检查 200，服务日志无报错。
  2. 小砺开发验证：全量测试 367 项（81 + 266 + 6 + 14）通过，Build、Lint（0 warning）、OpenAPI 契约检查通过；使用环境变量传入语雀 Token 实测 `liesmars-motion.yuque.com` 搜索与正文摘录通过。
- 生产操作：已获明确授权完成 `1846fb3` 上线与 `049`/`050` 迁移；小砺第一版尚未部署上线。
- 未完成或风险：等待用户提供 Vertex AI Service Account JSON 凭证文件后，将小砺第一版连同环境变量一起部署上线。
- 下一步：接入 Vertex AI JSON 凭证并上线小砺第一版，随后推进 P2 云服务器远程使用。

### 2026-12-15 codex/direction-facilities / 设备业务闭环

- 完成：借还审批与撤回闭环、设备归还与状态/位置更新、维修履历与附件（含媒体引用计数与自动回收联动）、设备状态变更审计明细与管理员可查询审计接口/面板。
- 代码和文档：`050_asset_lifecycle_closure.sql`、`server/services/lab-assets/*`、`server/routes/labAssets.ts`、`apps/web/features/console/lab-assets/*`、`docs/api/openapi.json`、`docs/PROJECT_STATUS.md`、`docs/architecture/PROGRESS.md`。
- 验证：全量测试 364 项（81 + 263 + 6 + 14）通过，Build、Lint（0 warning）、OpenAPI 契约检查通过，隔离 PostgreSQL 迁移（001–050）与借还/维修/附件回收/审计/公开边界演练通过。
- 生产操作：无。未应用 `049_asset_guides` 或 `050_asset_lifecycle_closure`，未修改线上数据库、服务或快照。
- 未完成或风险：生产迁移与候选上线（需确认备份和回滚方案）、异地备份与服务器冗余清理、小砺语雀知识库接入。
- 下一步：P1 数据与运维（候选版本上线方案确认与备份/恢复演练），随后推进小砺第一版。

### 2026-12-15 codex/direction-facilities / 84f5e84

- 完成：研究方向关联平台和设备、设备公开筛选、说明书和语雀教程链接、申请记录展示、小砺设备只读字段。
- 验证：80 + 255 + 6 + 14 项测试套件通过，构建、Lint、API 契约通过，隔离 PostgreSQL 演练通过。
- 生产操作：无。未应用 `049_asset_guides`，未修改线上数据库、服务或快照。
- 未完成或风险：借还闭环、维修履历、语雀知识库接入、生产迁移和异地备份。
- 下一步：设备业务闭环，然后做一次有备份和回滚方案的候选上线。

### 2026-12-15 codex/retire-paper-library / 66b32fc

- 完成：生产移除论文模块，停用失败的论文同步定时器，归档旧 RNAV systemd 服务，保留数据库和 COS 历史数据。
- 验证：生产六个公开页面、旧链接跳转、匿名控制台边界、回环端口和 Nginx 检查通过。
- 生产快照：`26550288-18b2-4418-9b92-44589d607f47`。
- 回滚：服务器 `/var/backups/rnav-release-5f0540d` 保存应用、数据库、快照指针和旧服务定义。

### 2026-11-24 c805943

- 完成：成员目录、管理员/成员角色、学位字段、媒体生命周期和双域名云端架构上线。
- 验证：浏览器、数据库隔离恢复、公开快照和媒体引用检查通过。
