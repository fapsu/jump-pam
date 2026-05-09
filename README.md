# JumpServer PAM 重开发

这是一个基于 React + TypeScript + Vite + Node HTTP API 的 JumpServer 风格 PAM 管理端重开发实现。当前实现覆盖控制台、身份认证/MFA、组织、RBAC、资产同步、账号自动化、访问控制、工单、工作台、审计、企业集成和品牌主题。

前端不维护独立业务状态，所有用户可变更的 PAM 数据都通过 `/api/*` 写入后端权威状态，再由后端返回完整状态刷新界面。后端还包含策略决策、适配器健康、MFA 保护的密钥访问和审计写入，避免关键能力只停留在 UI 演示。

源码分析与功能映射见 [docs/jumpserver-analysis.md](docs/jumpserver-analysis.md)。

## 运行

```bash
npm install
npm run dev -- --host 127.0.0.1
```

打开 `http://127.0.0.1:5173/`。`npm run dev` 会同时启动：

- API：`http://127.0.0.1:4174`
- Web：`http://127.0.0.1:5173`

## 验证

```bash
npm run lint
npm run test
npm run build
```

已实现的本地交互：

- RADIUS、短信、OIDC、OAuth2、SAML2、企业 IM 登录配置开关。
- 组织切换、组织列表和多租户隔离展示。
- RBAC 权限矩阵勾选。
- 云资产同步任务触发。
- 账号收集、账号改密、账号备份、风险检测任务触发。
- 工单批准/拒绝，并联动工作台命令复核状态。
- 自定义产品名、主题色和明暗模式。
- 工作台资产连接会调用后端策略，命中生产库复核时进入审批中。
- 高危命令会调用后端策略引擎，自动创建命令复核工单。
- 账号备份密钥查看必须经过后端 MFA 验证、Vault 健康状态和真实 Vault 密文读取，并写入审计；MFA 不再是前端按钮开关。
- Vault、短信、SSO、RADIUS、协议连接器、REST API 暴露后端适配器健康状态。
- OIDC 登录回调必须经过后端 SSO 适配器就绪检查、授权码换 token、userinfo 读取和审计写入，不能只在 UI 展示为已对接。
- 账号备份密钥读取采用 fail-closed：MFA 通过但 Vault 未达到 `生产连接正常`，或 Vault 密文读取失败时仍拒绝。
- 资产会话创建采用 fail-closed：协议连接器未达到 `生产连接正常` 时拒绝创建 SSH/RDP/DB/K8s/RemoteApp 会话。

## 生产适配器配置

`.env.example` 列出了真实接入所需环境变量。未配置时，企业集成页会把对应适配器标记为 `待配置` 和 `缺少生产配置`，不会伪装成已连接。

| 适配器 | 必需变量 | 探测方式 |
| --- | --- | --- |
| Vault | `PAM_VAULT_ADDR`、`PAM_VAULT_TOKEN` | `GET /v1/sys/health`，带 `X-Vault-Token`，结果脱敏写入状态。 |
| 短信网关 | `PAM_SMS_GATEWAY_URL`、`PAM_SMS_API_KEY` | `GET /health`，用于网关可达性，不发送真实短信。 |
| SSO / OIDC | `PAM_SSO_ISSUER_URL`、`PAM_SSO_CLIENT_ID`、`PAM_SSO_CLIENT_SECRET` | `GET /.well-known/openid-configuration`；登录回调会通过 `/oauth/token` 和 `/userinfo` 校验授权码。 |
| RADIUS | `PAM_RADIUS_HOST`、`PAM_RADIUS_PORT`、`PAM_RADIUS_SHARED_SECRET` | 配置完整后由 `/api/mfa/verify` 发起 Access-Request；挑战成功后才标记生产可用。 |
| 协议连接器 | `PAM_PROTOCOL_CONNECTOR_URL`、`PAM_PROTOCOL_CONNECTOR_TOKEN` | `GET /health`，用于 KoKo/Lion/Chen/Luna 类连接器池可达性。 |

所有适配器健康检查都会通过 `POST /api/adapters/:id/test` 写入审计。前端只展示安全端点、缺失变量、错误摘要和延迟，不输出 token、API key 或 RADIUS shared secret。

Vault 健康检查只是敏感信息读取的前置条件。`POST /api/accounts/backup/secret-access` 还会读取 `secret/data/pam/<kind>`，只有读取成功才返回脱敏后的 `vault:<kind>:****-<tail>`；读取失败会返回 `VAULT_SECRET_READ_FAILED` 并写入 `Vault 密文读取失败` 审计，不会用演示值替代真实密文。

MFA 验证由 `server/mfa.ts` 统一封装。`POST /api/mfa/verify` 必须提交 `{ "code": "..." }`；后端会优先选择已通过健康探测的短信网关，或使用已配置的 RADIUS 发起 Access-Request。没有生产 MFA 适配器、验证码为空、短信网关拒绝、RADIUS 拒绝或网络超时都会 fail-closed，并写入 `MFA 二次认证` 审计。验证码、短信 API key 和 RADIUS shared secret 不会进入返回状态或审计结果。

SSO 登录回调由 `server/sso.ts` 统一封装。`POST /api/sso/oidc/callback` 必须提交授权码、state 和 redirectUri；后端只有在 SSO 适配器达到 `生产连接正常` 后才会交换 token 并读取 userinfo。适配器未就绪、回调参数缺失、token 交换失败或 userinfo 缺失都会 fail-closed，并写入 `SSO 登录回调` 审计。授权码、client secret 和 access token 不会进入返回状态或审计结果。

`GET /api/health` 是进程 liveness，只表示 Node API 可响应。`GET /api/readiness` 是生产流量门禁：当生产适配器缺配置/连接失败、RADIUS 只完成配置但未做生产 Access-Request 探测、审计/录像/状态存储缺失或写入失败时返回 HTTP 503，并附带阻断项列表。前端使用 `GET /api/readiness-report` 获取同一份报告但固定返回 HTTP 200，避免浏览器把预期的 503 门禁记录为资源错误。编排系统应使用 readiness 决定是否接入流量，不能只看 health。

审计持久化使用 `PAM_AUDIT_LOG_PATH` 配置追加写入 JSONL。未配置时系统仍保留内存审计时间线，但审计中心会显示 `内存模式 / 缺少持久审计存储`。每条新审计事件都会生成 `sequence + previousHash + hash`，用于发现审计链断裂；生产环境建议把该 JSONL sink 替换或转发到对象存储、ES/OpenSearch 或合规 SIEM。

会话录像证据使用 `PAM_RECORDING_MANIFEST_PATH` 配置追加写入会话 manifest。未配置时，资产连接会在协议连接器检查之后继续 fail-closed，并返回 `会话录像存储未就绪`。manifest 记录 `sessionId / assetId / protocol / gateway / integrityHash`；生产环境需要把 manifest 与真实录像文件、对象存储路径和审计事件 request id 关联。

业务状态快照使用 `PAM_STATE_SNAPSHOT_PATH` 配置原子写入 JSON 快照。未配置时系统仍允许本地演示态操作，但审计中心和企业集成页会显示 `内存模式 / 缺少状态持久化`，提示 ACL、RBAC、工单和主题变更重启后会丢失。配置后，API 启动会读取并校验快照 hash；校验通过则恢复业务状态，校验失败会拒绝恢复并显示 `状态快照校验失败`。生产环境应迁移到数据库或可靠 KV，并把快照 hash 与审计事件关联。

敏感操作依赖适配器健康状态：

- `POST /api/mfa/verify` 需要短信或 RADIUS MFA 适配器满足生产边界并验证通过，否则保持 `mfaVerified=false`，返回 `MFA_ADAPTER_NOT_READY` 或 `MFA_CHALLENGE_FAILED`。
- `POST /api/sso/oidc/callback` 需要 SSO 适配器为 `生产连接正常` 且 IdP 回调验证成功，否则返回 `SSO_ADAPTER_NOT_READY` 或 `SSO_CALLBACK_FAILED`。
- `POST /api/accounts/backup/secret-access` 需要 MFA 已通过、Vault 适配器为 `生产连接正常` 且 Vault 密文读取成功，否则返回 `MFA_REQUIRED`、`VAULT_NOT_READY` 或 `VAULT_SECRET_READ_FAILED`。
- `POST /api/workbench/connect` 需要协议连接器为 `生产连接正常`，否则会返回 `连接失败` 会话状态，并写入 `连接器未就绪` 审计。
- `POST /api/workbench/connect` 同时需要会话录像 manifest sink 可写，否则返回 `连接失败` 并写入 `录像存储未就绪` 或 `录像写入失败` 审计。

## 后端 API

核心 API 位于 [server/api.ts](server/api.ts)，状态与业务动作位于 [server/store.ts](server/store.ts)。已覆盖：

- `GET /api/state`
- `GET /api/health`
- `GET /api/readiness`
- `GET /api/readiness-report`
- `PATCH /api/identity-providers/:id/toggle`
- `PATCH /api/access-rules/:id/toggle`
- `POST /api/account-tasks/:id/run`
- `POST /api/assets/sync`
- `PATCH /api/tickets/:id/transition`
- `PATCH /api/workbench/command`
- `PATCH /api/workbench/asset`
- `POST /api/workbench/connect`
- `POST /api/workbench/evaluate-command`
- `POST /api/mfa/verify`，请求体 `{ "code": "..." }`
- `POST /api/sso/oidc/callback`，请求体 `{ "code": "...", "state": "...", "redirectUri": "..." }`
- `POST /api/accounts/backup/secret-access`
- `POST /api/adapters/:id/test`
- `PATCH /api/roles/:id/permissions`
- `PATCH /api/appearance`

## 边界

当前已经具备前后端一致的本地 PAM 控制面闭环。Vault、短信、SSO 和协议连接器已经具备生产配置校验和健康探测入口；缺生产配置时会明确显示为风险，并阻断依赖这些适配器的敏感操作。MFA 由后端短信网关验证或 RADIUS Access-Request 验证决定，前端不能通过本地状态放行。OIDC 登录回调由后端完成授权码交换和 userinfo 校验，前端不能把静态 SSO 状态当作登录成功。Vault 敏感信息访问会在健康检查后继续执行真实密文读取，失败时 fail-closed。审计支持可配置 JSONL 持久化和哈希链状态；会话录像支持 manifest sink 并在缺失时阻断资产会话；业务状态支持可配置快照 sink、启动恢复和篡改校验风险展示；生产 readiness 会把未闭合风险汇总为 HTTP 503 门禁。SSH/RDP/VNC/DB/K8s 会话代理、真实录像文件采集、数据库状态模型和真实短信发送动作仍需要生产基础设施与凭证配合接入。
