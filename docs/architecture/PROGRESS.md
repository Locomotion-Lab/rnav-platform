# 架构重构进度入口

长期状态、代码分支、生产基线、数据关系、授权边界和 Agent 交接流程统一见[PROJECT_STATUS.md](../PROJECT_STATUS.md)。后续每次工作都要同时更新该文档和本页。

2026-12-15 生产环境已移除论文模块，详见[上线记录](retire-paper-library.md)。下列历史方案中有关论文审核和同步的内容已停用。

云端双域名已于 2026-11-24 上线。分域、控制台发布、老师论文审核与小砺只读接口见[目标方案](target-2026-11-24.md)。正式切换、回退、DNS/TLS 和语雀接入状态见[云端运维](cloud-operations.md)。

Phase 1 审计、Phase 2 功能精简与前后端分离、Phase 3 隔离双节点演练均已记录。Phase 3 的 Mac 迁移、隧道与切换操作已停用；已有 API、公开投影、发布和备份能力可沿用。

历史材料：[Phase 3 验证](../phase3/VALIDATION.md)、[Phase 2 目标](target-2026-11-02.md)、[Phase 2 验证](phase2-validation.md)、[Phase 1 审计](audit-2026-11-01.md)。

## 2026-12-15 研究方向与实验平台关联（开发分支）

1. 设备台账可按是否纳入下一次发布筛选，搜索支持公开中英文标题。公开开关开启且未退役的设备才符合条件。该状态不代表当前官网已经发布。
2. 新增设备先在设备管理中设置公开资料并发布。然后在对外展示信息管理的研究方向下多选已发布平台或设备，保存并再次发布。旧方向未配置关联时保留页面下方的平台展示。
3. 生成快照时重新核对每个 ID。已撤下或退役的目标不再输出链接，编辑器保留缺失项供移除。重新公开同一目标前应复核原关联。平台总览逐台展示同类平台。
4. 无需数据库迁移。发布包字段白名单新增 facilityIds，部署时先升级 Web 与后端再发布带关联的快照。回退时先恢复旧快照，再回退代码。
5. 全量测试 355 项通过，构建、Lint、API 契约检查通过。Chrome 使用合成接口在 390px、1440px 验证关联选择组件。未在生产环境保存或发布。

## 设备使用资料与申请记录（开发分支）

- 管理员在设备编辑中维护 HTTPS 说明书和语雀教程链接。请粘贴不带查询参数的正式文档地址。语雀文档的实际阅读权限仍由语雀控制。设备详情的「使用与位置」显示链接，「申请记录」展示当前账号可见的申请与审批意见。普通成员只读自己的申请。
- 小砺设备查询复用设备读取权限，返回存放位置、说明书与教程链接。未开放文档抓取或写操作。官网设备投影不包含这些字段。
- 发布前备份 PostgreSQL，在迁移账户下运行 npm run db:migrate，确认 049_asset_guides 已应用后再切换后端。该迁移只增加两列，旧记录默认空字符串。回退保留列和已有资料。旧客户端省略字段时保留数据，显式提交空字符串可清空链接。
- 隔离 PostgreSQL 14 演练覆盖新增设备、旧客户端更新保留教程、公开快照不含内部链接和位置、显式清空。存在 pg 9 升级前需处理的并发查询弃用提示。未执行生产迁移或真实账号编辑。
- 下一步为候选版本上线演练与发布、备份与恢复演练、小砺第一版（语雀只读知识库检索）。远程服务器使用及小砺管理员操作后续单独推进。

## 2026-12-15 设备业务闭环（开发分支）

- 借还审批闭环：阻止对已报废、维护中或本人正在使用的设备提交申请，审批批准前再次校验设备状况防止并发冲突；新增待审批申请撤回（`POST /api/lab-assets/usage-requests/:id/cancel`）与设备归还（`POST /api/lab-assets/assets/:code/return`），归还时释放占用、更新存放位置并回写 `returned_at`/`returned_by`/`return_note`。
- 维修履历与附件：新增增量迁移 `050_asset_lifecycle_closure.sql`（增加归还字段、`lab_asset_maintenance_records` 与 `lab_asset_maintenance_attachments`），接入 `rnav_media_reference_count` 与媒体生命周期触发器（禁止引用回收站媒体，删除记录后自动回收无引用图片）。新增进行中维修自动将设备置为维护中，全部完成后自动恢复正常。
- 审计与公开边界：补充设备编辑、借还、撤回、维修等操作的 `audit_logs` 状态变更明细，新增管理员可查询审计接口 `GET /api/lab-assets/audit-logs` 及设备详情抽屉的「维修履历」「变更审计」面板；官网公开投影仍不包含借用人、申请记录、维修履历与审计数据。
- 验证：全量测试 364 项（81 + 263 + 6 + 14）、Build、Lint（0 warning）、OpenAPI 契约检查及隔离 PostgreSQL 迁移（001–050）与业务闭环演练全部通过。2026-12-15 已上线至生产 `1846fb3`（数据库已备份至服务器 `/var/backups/rnav-release-1846fb3` 及 Mac mini `~/Backups/rnav/2026-12-15-1846fb3/`，已应用迁移 `049`、`050` 并通过健康检查）。

## 2026-12-15 小砺第一版（开发分支）

- 多源只读检索：新增语雀只读客户端（默认 `liesmars-motion.yuque.com`，自动过滤 `/qnec8z/` 个人工作区，通过 `YUQUE_TOKEN` 环境变量鉴权）、设备与平台台账检索（复用 `lab_assets.read`/`write` 权限且不含隐私字段）、成员公开资料检索；所有回答均附站内业务链接或语雀原文链接。
- 多模型提供方预留：新增统一客户端 `server/services/assistant/llmClient.ts`，通过环境变量 `LLM_PROVIDER=auto|vertex-ai|google-ai-studio|openai-compatible` 零代码切换 Vertex AI、Google AI Studio（`GEMINI_API_KEY`）与 DeepSeek / OpenAI 兼容接口（`LLM_BASE_URL`、`LLM_API_KEY`/`DEEPSEEK_API_KEY`、`LLM_MODEL`）；未配置凭证或模型异常时自动降级为只读检索摘要模式。
- 控制台界面与路由：新增 `POST /api/assistant/chat`、`GET /api/assistant/yuque/search`、BFF 代理 `/api/assistant/[[...path]]` 与 `/console/assistant` 对话工作台。
- 验证：全量测试 368 项（81 + 267 + 6 + 14）、Build、Lint、OpenAPI 契约检查及 `liesmars-motion.yuque.com` 实测检索通过。等待确认模型提供方凭证后部署上线。
