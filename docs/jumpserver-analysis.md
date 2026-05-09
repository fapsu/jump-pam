# JumpServer 重开发参考分析

## 上游源码结构

本次分析参考了 `jumpserver/jumpserver` 当前 `dev` 分支源码，临时克隆目录为 `/tmp/jumpserver-upstream`，没有把上游源码复制进本项目。

核心后端是 Django app 分层：

| 模块 | 源码位置 | 重开发映射 |
| --- | --- | --- |
| 用户、组织、角色 | `apps/users`、`apps/orgs`、`apps/rbac` | 组织管理、RBAC 权限矩阵、工作平面 |
| 资产与授权 | `apps/assets`、`apps/perms` | 资产列表、资产树、云同步、资产授权 |
| 账号与自动化 | `apps/accounts` | 账号收集、账号改密、账号备份、风险检测、账号密文 API |
| 访问控制 | `apps/acls` | 登录审批、资产连接复核、命令复核、连接后改密、数据脱敏、连接方式控制 |
| 工单 | `apps/tickets` | 资产授权、登录复核、资产连接复核、命令复核、一级/二级审批 |
| 会话与审计 | `apps/terminal`、`apps/audits`、`apps/reports` | Web 终端、会话趋势、命令审计、文件传输审计、录像/在线监控 |
| 系统设置 | `apps/settings`、`apps/authentication`、`apps/notifications` | LDAP/SSO/MFA、短信、企业集成、自定义 LOGO 与主题 |

README 还将产品组件拆成 Lina（Web UI）、Luna（Web Terminal）、KoKo（字符协议连接器）、Lion（图形协议连接器）、Chen（Web DB）、Client，以及企业版连接器 Tinker/Panda/Razor/Magnus/Nec/Facelive。这次重开发的前端原型按这些边界组织为控制台、身份安全、资产管理、权限策略、工作台、审计、系统集成。

## 功能覆盖

| 必须功能 | 当前实现 |
| --- | --- |
| 访问控制 | `访问控制` 页面，包含 ACL 规则、优先级、审批/拒绝/接受/通知/连接后改密、连接方式控制、命令组。 |
| RADIUS 二次认证、短信认证 | `身份认证 / MFA` 页面展示配置；`账号自动化` 页面提交验证码到后端，由短信网关或 RADIUS Access-Request verifier 决定是否通过。 |
| 组织管理 | `组织管理` 页面，展示全局组织、独立租户、共享审计组织。 |
| 资产同步 | `资产与同步` 页面，支持执行云资产同步并展示公有云、私有云、Kubernetes 同步源。 |
| 工单管理 | `工单管理` 页面，支持资产授权、登录复核、资产连接复核、命令复核，并可批准/拒绝。 |
| 账号备份 | `账号自动化` 页面，展示定时备份结果、SFTP/邮件通道和 MFA 查看备份密钥。 |
| 角色管理 RBAC | `角色管理 RBAC` 页面，提供系统角色、组织角色和权限矩阵。 |
| 账号改密 | `账号自动化` 页面，包含生产账号改密任务和进度。 |
| 自定义 LOGO 与主题 | `LOGO 与主题` 页面，可实时修改产品名称、主题色和明暗模式。 |
| 单点登录系统对接 | `身份认证 / MFA` 和 `企业集成` 页面，覆盖 OIDC、OAuth2、SAML2、企业微信/钉钉/飞书；OIDC 回调由后端校验授权码和 userinfo。 |
| 资产登录与命令复核 | `资产登录 / 命令复核` 页面，资产连接、命令策略、审批状态都由后端返回；终端画面仍是本地连接器边界展示。 |
| 账号收集 | `账号自动化` 页面，包含 Linux 特权账号收集任务和执行状态。 |

## 当前全栈实现

当前交付已经从纯前端原型升级为本地全栈闭环：

- `server/store.ts` 是业务状态权威来源，包含组织、资产、身份源、访问控制、账号任务、工单、RBAC、审计、同步源、企业集成、适配器健康和品牌主题。
- `server/api.ts` 暴露 `/api/*` 动作接口；所有会改变业务状态的前端操作都调用后端，后端返回完整状态。
- `server/policy.ts` 提供后端策略决策：高危命令命中 `acl-04` 创建命令复核工单；高风险数据库资产命中 `acl-02` 进入资产连接复核。
- `server/adapters.ts` 提供 Vault、短信、SSO、RADIUS、协议连接器和 REST API 的生产配置校验、脱敏状态和健康探测。缺少环境变量时会作为生产风险返回；HTTP 类适配器支持真实 `/health` 或 discovery 探测；RADIUS 当前只做配置完整性判断。
- `server/mfa.ts` 提供 MFA 验证边界。前端只能提交验证码，不能本地切换 MFA 状态；后端优先调用生产短信网关，也支持 RADIUS Access-Request，失败时保持 `mfaVerified=false` 并写入审计。
- `server/sso.ts` 提供 OIDC 登录回调边界。前端只能提交授权码，不能本地声明登录成功；后端要求 SSO 适配器就绪，完成 token 交换和 userinfo 读取后才更新当前用户并写入审计。
- `server/secrets.ts` 提供 Vault 密文读取边界。账号备份密钥查看不再只依赖 Vault 健康状态；MFA 和 Vault 健康都满足后，还必须从 Vault KV 路径读取密文，读取失败会 fail-closed 并写入 `Vault 密文读取失败` 审计。
- `server/readiness.ts` 提供生产 readiness 门禁聚合。`/api/health` 只做进程 liveness；`/api/readiness` 在生产适配器、RADIUS 探测、审计/录像/状态存储存在阻断风险时返回 HTTP 503，避免编排系统把不可审计或不可连接的实例接入流量；`/api/readiness-report` 为前端提供同一份 200 报告，避免预期 503 污染浏览器控制台。
- `server/audit.ts` 提供审计事件哈希链和可配置 JSONL sink。没有 `PAM_AUDIT_LOG_PATH` 时，审计仍进入内存时间线，但状态会标记为 `缺少持久审计存储`。
- `server/recording.ts` 提供会话录像 manifest 哈希和可配置 JSONL sink。没有 `PAM_RECORDING_MANIFEST_PATH` 时，资产会话会在进入 ACL 前 fail-closed，避免无录像证据的生产访问。
- `server/state-persistence.ts` 提供业务状态快照哈希、可配置原子 JSON sink、启动恢复和 hash 校验。没有 `PAM_STATE_SNAPSHOT_PATH` 时，ACL、RBAC、工单、主题等变更仍可用于本地演示，但会被标记为 `缺少状态持久化` 的生产风险；快照被篡改时会拒绝恢复并标记 `状态快照校验失败`。
- 账号备份密钥和资产连接已经改为 fail-closed：Vault 未健康或密文读取失败时拒绝密钥查看；协议连接器未健康时拒绝创建资产会话。
- `src/api.ts` 是前端唯一 API 客户端；`src/App.tsx` 只保留导航等 UI 状态。
- Vite 通过代理把 `/api` 转发到 Node API，保证开发环境下前后端使用同一套状态。
- 后端 store/API 有 Vitest 覆盖，验证工单审批联动命令复核、账号任务执行、ACL 切换、品牌更新、MFA verifier 边界、OIDC 回调 verifier 边界、MFA 密钥访问、Vault 密文读取、策略命中、资产连接、适配器缺配置风险、凭证脱敏、健康探测、适配器审计写入、生产 readiness 门禁、审计哈希链/持久化状态、会话录像 manifest 状态、业务状态快照持久化与启动恢复状态，以及 Vault/协议连接器/录像存储未就绪时的 fail-closed 行为。

## 设计取舍

代码没有复制 JumpServer 上游实现，只使用其模块边界和产品信息做功能映射。真实 SSH/RDP/VNC/DB/K8s 协议代理、HashiCorp Vault、短信平台和企业 IdP 需要外部基础设施与凭证；当前项目以可测试的后端适配器边界表达这些能力，并把配置校验、健康检查、SSO/MFA verifier、策略决策和审计写入做成可验证后端行为，不伪装为已经连接生产环境。

后续若要产品化，建议按以下顺序落地真实基础设施：

1. 将当前快照式资源模型迁移到数据库：组织、用户、角色、资产、账号、授权、ACL、工单、审计事件。
2. 将当前 `server/policy.ts` 扩展为可配置策略引擎，支持命中解释、优先级、二级审批和策略版本。
3. 将当前 Vault 密文读取延伸到租户级 mount、路径策略、短期 token、审计 request id 绑定和密钥轮换写回。
4. 将当前协议连接器健康探测延伸到独立连接器服务，并用 WebSocket / WebRTC / Guacamole 类协议隔离。
5. 将当前 JSONL 审计和录像 manifest sink 扩展为异步对象存储/ES/OpenSearch/SIEM 写入，并为录像文件本体建立相同的完整性链，避免阻塞会话链路。

## 参考来源

- GitHub 源码与 README：https://github.com/jumpserver/jumpserver
- 企业版功能页：https://www.jumpserver.org/enterprise.html
- JumpServer 文档：https://docs.jumpserver.org/zh/v4/
- 访问控制文档：https://docs.jumpserver.org/zh/v4/manual/admin/console/access_control/acls/
