# 远程工作台界面与审计闭环设计

## 背景

当前项目已经具备 PAM 控制台、身份认证、组织/RBAC、资产与账号自动化、访问控制、工单、审计中心、SSH/SFTP 本地连接和 Playwright E2E 覆盖。用户希望继续开发接近 JumpServer Luna 的远程访问界面：左侧资产树、顶部菜单、标签页、多协议会话区、文件管理、数据库、Kubernetes、RDP/VNC 等远程工作区必须是可交互功能，而不是静态占位。

本阶段采用方案 2：会话模型优先，UI 同步落地。范围从“全协议真实连接器”收敛为“远程界面完整落地”。SSH/SFTP 继续接现有真实本地连接能力；RDP、VNC、Kubernetes、Database、RemoteApp 先由后端开发模拟连接器驱动，但必须产生真实后端会话、在线监控、审计日志、录像时间线和 E2E 证据。

## 目标

- 重构工作台为 Luna 风格远程工作区，包含顶部菜单、资产树、标签栏、主工作区、底部状态栏和会话设置入口。
- 所有可见菜单、按钮、资产搜索、刷新、标签切换、窗口列表、主题/语言/水印/录像设置都必须有实际行为。
- 统一所有协议的远程会话模型，前端只消费后端返回的会话、tab、activity、recording 和 audit 状态。
- SSH Web CLI 和 SFTP 文件管理继续使用现有真实本地 SSH/SFTP bridge。
- RDP、VNC、Kubernetes、Database、RemoteApp 先走后端模拟连接器，并明确显示“开发模拟连接器”状态，避免误导为生产真实连接。
- 审计中心必须能看到远程工作台产生的会话、命令、文件、操作、在线监控和录像回放事件。

## 非目标

- 本阶段不实现真实 RDP/VNC 图形协议网关。
- 本阶段不接真实 Kubernetes API Server 或真实数据库驱动。
- 本阶段不实现桌面客户端拉起能力。
- 本阶段不迁移到数据库持久化；继续使用当前 store、审计 sink、录像 sink 和状态快照边界。

## 架构

后端新增或扩展 `RemoteWorkspace` 领域模型，作为远程工作台的权威状态来源。前端工作台不再通过本地 UI 状态拼接远程界面，而是渲染后端返回的 workspace view。

核心模型：

- `sessions`：所有 SSH、SFTP、RDP、VNC、Kubernetes、Database、RemoteApp 会话。
- `tabs`：顶部标签页，包含会话 id、协议、资产、标题、激活状态、关闭状态。
- `activity`：协议活动事件，例如终端输出、文件传输、K8s 命令输出、数据库查询结果、图形桌面窗口事件。
- `recordingTimeline`：录像回放时间线，按会话聚合连接、命令、文件、窗口、查询等证据。
- `onlineSessions`：审计中心在线监控列表，与打开的 workspace session 同源。
- `auditEvents`：连接、关闭、命令、查询、上传、下载、窗口切换、设置变更等审计事件。

协议连接分两类：

- 真实连接器：SSH Web CLI、SFTP 文件管理，复用当前本地 SSH/SFTP bridge 和 fail-closed 逻辑。
- 开发模拟连接器：RDP、VNC、Kubernetes、Database、RemoteApp，由后端生成可交互状态、活动事件、录像时间线和审计事件。

## 页面结构

远程工作台嵌在当前 PAM 控制台内，主区域重构为 Luna 风格工作区。

### 顶部菜单栏

菜单项包括 `File Manager`、`View`、`Language`、`Setting`、`Tabs`、`Theme`、`Help`、`窗口列表`。每个菜单必须打开下拉菜单或设置面板。

预期动作：

- `File Manager`：打开 SFTP、上传下载面板、最近文件传输。
- `View`：折叠资产树、显示类型树、切换水印、切换全屏工作区。
- `Language`：中文/英文切换，影响工作区菜单和状态文案。
- `Setting`：打开会话设置，包括录像、水印、分辨率、键盘布局、剪贴板策略。
- `Tabs`：新建/关闭/关闭其他/恢复最近关闭标签。
- `Theme`：深色、浅色、高对比远程主题。
- `Help`：快捷键、协议说明、审计说明。
- `窗口列表`：列出当前 tabs，点击后激活对应会话。

### 左侧资产树

资产树包含收藏夹、组织资产、DB、K8s、RDP、SSH、RemoteApp 分组。支持展开/折叠、类型树切换、搜索、刷新和选中状态同步。

点击资产时打开连接弹窗，展示该资产支持的协议入口。SSH 资产支持 SSH/SFTP；Windows 资产支持 RDP/VNC；Kubernetes 资产支持 K8s workspace；数据库资产支持 DB Explorer；RemoteApp 资产支持 RemoteApp workspace。

### 标签栏

每个打开的远程会话生成一个 tab，例如 `Ubuntu 22.04`、`DB-PostgreSQL`、`Windows 2022`、`Kubernetes`。tab 支持切换、关闭、从窗口列表定位。关闭 tab 时必须调用后端关闭会话，并写入审计。

### 主工作区

- SSH：终端输出、命令输入、命令复核状态、水印和录像状态。
- SFTP：路径面包屑、文件表格、上传、下载、新建文件、新建文件夹、重命名、删除、单选、多选。
- RDP/VNC：模拟桌面画布、窗口标题栏、任务栏、分辨率切换、剪贴板策略提示、窗口切换事件。
- Kubernetes：namespace/resource tree、kubectl 输出区、资源详情、事件列表。
- Database：数据库/schema/table 树、SQL 编辑器、结果表格、执行日志。
- RemoteApp：应用窗口画布、启动状态、窗口事件和策略提示。

### 底部状态栏

显示版本、类型树状态、当前连接器、录像状态、在线会话数量和最后审计哈希。

## 协议行为

### SSH Web CLI

连接成功后创建远程会话和 tab，写会话审计。命令执行通过现有 SSH bridge；普通命令写命令审计并追加终端活动；高危命令进入命令复核并暂停执行。终端输出进入录像时间线。

### SFTP 文件管理

文件列表、上传、下载、新建、重命名、删除继续通过现有 SFTP bridge。每个文件动作写文件传输审计和录像事件。路径面包屑必须使用非空按钮文本，避免出现空白按钮。

### RDP / VNC

后端模拟图形会话，生成桌面状态、窗口事件、分辨率变化、剪贴板策略和连接状态。UI 渲染可交互画布，标识“开发模拟连接器”。录像回放展示桌面连接、窗口切换、策略提示和关闭事件。

### Kubernetes

后端模拟 K8s connector，支持 namespace/resource tree、`kubectl get pods`、`kubectl describe pod` 和事件列表。命令输出写命令审计，资源查看写操作审计，输出进入录像时间线。

### Database

后端模拟 DB connector，支持 schema/table tree、SQL 查询、结果表格和执行日志。`SELECT` 写命令/操作审计；危险 SQL 进入命令复核；查询结果进入录像时间线。

### RemoteApp

后端模拟远程应用会话，生成应用启动、窗口激活、策略提示和关闭事件。UI 渲染应用窗口画布，后续可替换为真实 RemoteApp 连接器。

## 数据流

1. 用户在资产树点击资产。
2. 前端请求后端打开连接弹窗所需协议能力。
3. 用户选择协议并点击连接。
4. 后端创建 session、tab、online session、recording manifest 和初始 audit event。
5. 前端刷新 workspace view，激活对应 tab。
6. 用户执行协议动作，例如命令、查询、文件操作、窗口切换。
7. 后端追加 activity、recording timeline 和 audit event。
8. 审计中心从同一份状态构建在线监控、分类日志和录像回放。
9. 用户关闭 tab 或审计员强制断开，后端更新 session 状态并写关闭审计。

## 错误处理

- 真实 SSH/SFTP 缺少配置、探测失败、录像 sink 未就绪时仍 fail-closed。
- 模拟协议不得显示为生产真实连接；状态必须明确标识“开发模拟连接器”。
- 任何连接失败都必须写审计，并在 tab、通知、在线监控中一致体现。
- 会话关闭、断线、复核拒绝必须同步更新 tab、activity、online session 和审计中心。
- 前端菜单动作失败时展示后端错误原因，不在本地伪造成功状态。

## 测试计划

### 后端测试

- 为 SSH、SFTP、RDP、VNC、Kubernetes、Database、RemoteApp 创建远程会话。
- 关闭会话后 tab 关闭、online session 移除、审计写入“关闭会话”。
- SSH 普通命令成功，高危命令进入命令复核。
- SFTP 上传、下载、新建、重命名、删除写文件审计和录像事件。
- K8s 资源树、get/describe 输出和审计事件正确。
- DB schema tree、SELECT 结果、危险 SQL 复核正确。
- RDP/VNC 模拟桌面事件、分辨率、剪贴板、窗口事件写入活动与录像。
- 审计中心在线监控、录像回放、分类日志能读到远程工作台事件。

### 前端测试

- 各协议工作区渲染分支正确。
- 顶部菜单全部可点击并产生状态变化或打开面板。
- 标签页切换、关闭、窗口列表定位正确。
- 搜索、刷新、类型树过滤真实影响资产树。
- 主题、语言、水印、录像开关影响工作区展示。

### E2E 测试

- 打开工作台，搜索资产，选择不同协议连接。
- SSH：连接、执行命令、命令复核。
- SFTP：文件 CRUD 和上传下载。
- RDP/VNC：打开图形会话，切换窗口，修改分辨率，审计中心可回放。
- Kubernetes：打开资源树，执行 get/describe，审计中心可回放。
- Database：打开 schema/table，执行查询，审计中心可回放。
- 关闭 tab 后在线监控消失，审计日志保留。

## 验收标准

- 截图中的顶部菜单、左资产树、标签栏、主工作区、底部状态栏完整落地。
- 所有可见菜单和按钮都有实际行为。
- 非真实连接器协议有“开发模拟连接器”标识。
- 审计中心能看到远程工作台产生的所有会话、命令、文件、录像事件。
- `npm run build`、`npm run lint`、`npm test`、`npm run test:e2e` 全部通过。

## 后续演进

本阶段完成后，可以逐步将模拟连接器替换为真实连接器：

1. Kubernetes 接真实 kubeconfig / API Server。
2. Database 接真实驱动和只读查询沙箱。
3. RDP/VNC 接 Guacamole、noVNC、FreeRDP 或等价图形网关。
4. RemoteApp 接真实应用发布机。
5. 桌面客户端拉起能力接入同一套会话、审计和录像模型。
