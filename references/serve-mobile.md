# Serve 与移动端

核对日期：2026-12-02。平台选择、公开包和运行验收见[跨平台接入](platforms.md)；精确运行基线以项目锁文件和本 Skill 的 `compatibility.json` 为准。“已发布”只说明发行物可取得，不表示当前应用已完成联调。

## 先确认客户端与服务端属于同一条路径

当前已发布的 Node/Web 服务基线为 **`@tansr/serve@0.19.0`** 与 **`@tansr/api-client@0.7.0`**（`latest` 与 `next` 同指，操作目录 `API_MANIFEST_REVISION = 28`，93 ops，包含受控待重放操作 `session.pending_replay.replay` / `session.pending_replay.discard` 及开放错误 `detail.reason`/`detail.scope`；公网 `serve-demo.zip` 已同步升级至 `@tansr/serve@0.19.0` 并逐字节回读核验，详见 `compatibility.json`），新 Node/Web 客户端经公开 `@tansr/api-client/api` 使用统一 `/api`。客户端先读取 manifest/capabilities，再按操作名调用；参数与返回类型从实际安装包读取，不复制旧 `/v2` 的请求和 SSE 解析器。`@tansr/api-client@0.7.0` 同时包含 `./terminal/node` 完整终端持久化接口及 Windows `./sdk2/node` owner helper 经 stdin 送入的启动修复。
`@tansr/serve@0.19.0` 在平台工厂中正式支持 `authorizeTurn` 逐轮授权钩子（控制面 `/t1/config`、`/t1/heartbeat` 与执行面每轮短票双通道分离，兼容应用级 `requireTurnGrant` 强制策略）以及持久化 `meta.pendingReplay`（跨热槽回收/重启水合，待重放轮通过 `POST /api/sessions/:id/replay-pending-turn` 或 `DELETE /api/sessions/:id/pending-replay` 显式处置）。

公开原生客户端并未同时换版：Android Maven 已有 `0.5.0` 的 `/api` 消费实现，但公开 Android Demo 仍锁 `0.4.0`；iOS 公开 SPM/Demo 仍为 `0.3.0`；鸿蒙公开 HAR 仍是旧 `0.1.0` 分发件。这三份旧 Demo 按自身 SDK 使用 legacy `/v2`。不能批量替换 URL，把旧事件和错误体当作统一包络，也不能把 Android `0.5.0` 接到未经核对的旧 Serve。

| 选定路径 | 实施规则 |
| --- | --- |
| 新 Node/Web 服务客户端 | 采用已发布的 Serve/API client 匹配组合，复用官方 Serve Demo 的统一客户端接线；先完成能力协商 |
| Android `0.5.0` | 三核心模块统一 `0.5.0`，需要档案接收器才加入同版 `receiver-android`；搭配具有 `/api` 门面及所需合同族的 Serve，做实际兼容验收 |
| 公开 Android `0.4.0`、iOS `0.3.0`、鸿蒙旧 HAR Demo | 保留包内精确锁和 SDK 行为；明确登记其 legacy `/v2` 依赖，检查目标服务仍提供所需读写操作 |
| 既有旧应用 | 先记录服务版本、客户端版本、合同族和实际入口；迁移按一组版本完成，保留回滚材料；不静默回退旧入口 |
| Electron | 保持主进程完整 SDK 与 IPC 模式，见[桌面路径](platforms.md#electron)；无需为了统一移动接线改成 Serve 薄客户端 |

旧入口处于退役安排中。`0.15.0` 的退役提示不等于已经移除 `/v2`；目标部署也可能使用只读或禁用策略。收到 410、合同不可用或能力缺失时，展示具体原因并升级匹配的客户端/服务端，不试探其他前缀绕过。禁止承诺旧 Demo 可永久连接未来 Serve。

## 多用户服务、无盘边界与登录

`@tansr/serve` 是嵌入 Node 后端的 REST + SSE 服务库。**自 `0.16.0` 起 Serve 已收口为无盘宿主形态**：旧本机目录存储 `createServeAgentSessionStore({ dir })` 已退役并在运行时抛出 `unsupported_capability` 拒绝启动；CLI `tansr serve` 同样退役裸起形态，必须显式传入 `--v2 --host-module <绝对路径.cjs> --host-module-sha256 <sha256>`。新建本地联调后端可用 `createAgentSessionFactory({ platform, cwd })` 无盘内存起步（省略 `store`，即本 Skill `serve-starter@0.2.0` 的做法，跨重启恢复返回 `409 resume_unavailable`）；生产需跨重启持久化时，须显式注入 `terminal` 或 `cloud` 事务持久化后端（`@tansr/serve/extensions` 的 `createPlatformServeArchiveHost` / `createSharedSqlSessionPersistence` 等）。

项目已有受控后端就复用；缺少时由助手沿官方资产建立并完成客户端地址、登录和业务接线，不能把“自己的 Serve”留作用户另行准备的前提。`myAuth.verify` 等业务占位函数由助手在应用中实现或接入现有登录，不能当作库自带登录；本地准备与缺凭据边界见[前后端交付](build.md#把所需后端一起交付)。

**过载与并发容量合同（0.16.0–0.17.0）**：
- `/v2` 容量/锁等待/池满拒绝统一返回 `503 overloaded`（附 `Retry-After` 与白名单 `error.detail{ scope, reason }`），主体并发/预算上限返回 `429 rate_limited` / `429 session_limit_exceeded`；归档原提交退避重放用尽或失回返回 `409 reconciliation_required`（事件流发一帧 `turn.error{ scope: 'server.persistence', errorKind: 'reconciliation_required', recoverable: false }`）。
- `0.17.0`（contract-v0.31）起，轮内模型调用前遇到确定未执行的存储容量拒绝时产出 `turn.aborted{ reason: 'overloaded' }`（不混记为 `internal_error`，不受 `overloadWire` 门控）；自适应容量在非 `critical` 压力下保留非控制余量（`sseLimit` 不再塌零），健康窗口按 `+ceil(baseline / 4)` 回升至基线并对算力压力实行 2 拍防抖。
- 运维环境变量表为 47 键（含 `TANSR_SERVE_OVERLOAD_WIRE=compat|full`，缺省 `compat` 保旧客户端兼容，确认全端容忍新码后再开 `full`）。

`startServer.createSession` 与 `v2.createSession` 在旧例中分别对应不同工厂合同；即使外部改走 `/api`，宿主内部装配也不等于把两个字段合并。不要把同一个 `build.factory` 盲填所有入口，不为未使用的管理入口杜撰终端用户身份。以安装版本类型和官方 Demo 的完整装配核对。

| 信任边界 | 接线 |
| --- | --- |
| 网页/手机 → 自家服务 | `authenticate(req)` 校验真实登录态，身份从可信登录系统取得；每个 sessionId 操作再校验归属 |
| Serve → Tansr 平台 | 应用 ID/AppKey 留服务端；按用户取得平台运行凭据，不将其发给网页或手机 |
| 运维 → 管理入口 | 若该版本仍装配管理接口，使用独立强随机运维凭据；终端用户不能复用它 |

官方 Serve Demo 的登录与刷新服务是可复用示例。生产要接现有用户系统、限速和撤销；公开账号注册并非 Demo 已有功能。终端只持有自己的短期开发者登录票据。CORS、难猜 sessionId、登录按钮和模型提交的 userId 均不能替代用户/租户授权。

系统角色在平台或服务端配置；`prompt`、`send()` 是普通用户输入。业务工具在执行处校验用户与租户，应用能力、工具权限与预算仍由原执行层裁决。

## 统一 API 的流式与完成语义

复用官方 `unified-client.ts` 对公开 API client 的接线，不另写协议实现：

- 先发现 manifest、capabilities 和可用会话族；操作名、请求头与 schema 取自所选公开包。缺合同头或协商失败即停止。
- 202 只代表已受理。统一事件流中以 `terminalStatus` 判断 completed/aborted/unknown；终态前 EOF、坏帧和网络失败保持未完成，部分文字不算成功。
- 五种游标各守原语义；事件续流游标、历史位置和档案 ACK 不互换。保存和透传实际 SDK 给出的值，不自行加一、猜测或重建。
- 写请求超时不自动重发、换幂等键或改前缀。保留原操作身份，按该操作公开合同查询/对账；若没有恢复入口则显示“结果未确认”。
- 权限、提问和端侧工具分别接桥。权限按原 requestId/digest、期限和真实用户决定回执；普通消息不表示批准。没有处理者按拒绝处理。

旧 SDK 的 `/v2` 事件泵、seq 去重、Last-Event-ID、gap 后历史恢复仍由该 SDK 负责，不把上面的统一包络字段套到旧原生 Demo。两种事件格式不能在同一解析器中靠猜测混用。

直接使用 Android `0.4.0` 时，`openSession` / `attachSession` 返回会话实例后，还需按宿主生命周期调用 `AgentSession.start()` 启动事件泵；已有 Compose 宿主若负责启动，则沿用它的接线。建会成功不表示已经订阅事件。恢复后需要确认历史装载与事件订阅就绪，再据实际视图及终态展示结果，不能因测试订阅开始晚而将已完成任务判为无响应。

自定义工具的 `readOnly` 描述不等于权限白名单，未知工具仍可能收到 `ask`。必须展示并按真实用户选择回复当前请求；业务数据只读与工具审批是不同的检查。本轮受控配对对 `read_order` 逐请求明确批准，对 `write_order` 拒绝，核实拒绝后业务执行次数为零，没有关闭全局审批。

## 持久化、生命周期与媒体

生产接入持久化 store 后再承诺重启恢复。工厂写入 store 与服务端读取端必须对应；无 store 的 `resume_unavailable` 是配置问题。文件存储不可由多个进程共享同一卷并发写；确有多副本需求时再按该版本支持方式设计路由与存储。

重连保留原 sessionId，由 SDK 执行 attach/resume 和视图恢复；断网不自动新建付费会话。回后台停止订阅、回前台按 SDK 生命周期恢复。退出登录隔离账户的历史、草稿、游标与迟到结果。401 只在公开合同允许时有限刷新，403/429/5xx 不等于令牌失效。

档案接收、耐久 ACK、设备工具和加密只在所选**已发行包**确有该能力时启用。下载完成不等于持久化完成；本地源码出现 `sdk2` 类型不证明公共 iOS/HAR 已包含。已保存、已关闭、已删除和底层资源已释放必须分开表示。

媒体复用 SDK 的工具产物投影。图片、视频、语音下载失败时保留原执行状态，不自动再次付费生成；不从文本中的 URL 猜出未保存的工具产物。录音、播放、相册授权及系统推送由宿主适配，手机系统权限不能替代工具审批。

## 部署、停止与验证

本地先绑定回环。助手分别启动客户端和所需 Serve / 登录服务，核对各端运行状态、健康及实际连接地址，再从客户端验证端到端流程；缺凭据时保留平台调用未验状态。生产由宿主提供 HTTPS、登录与必要的网络控制；SSE 反代关闭缓冲并让读超时覆盖心跳。健康/指标入口的暴露依实际配置，不把管理面直接当公开 API。

宿主接 SIGINT/SIGTERM，按所选包执行 drain、等待资源收尾，再释放 store/MCP 等资源。`@tansr/serve@0.19.0` 的官方 Demo 与本 Skill `serve-starter@0.2.0` 均使用 `settleResources()`；停止 HTTP 监听、手机断开或有限观察超时都不能代替资源结算成功。持久化失败要让界面显示未可靠保存，原始请求或 cause 不能无筛选写进日志。

Android 模拟器通常通过 `10.0.2.2` 访问开发机，也可显式设置 ADB 转发；iOS 模拟器通常可用 `127.0.0.1`。真机填写可达服务地址，不能填 `0.0.0.0`。HTTP 调试遵守所选 Demo 的显式开关，生产保持 HTTPS。

至少验证真实界面的登录、建会/发消息、流式终态、拒绝审批、取消、断网重连、服务重启恢复和两用户隔离。媒体与设备工具按承诺的能力单独验收；付费调用须有既有授权或具体预算确认。只有协议测试或构建时，交付明确写“平台运行待验”。详细逐平台门见[跨平台接入](platforms.md)。

官方入口：[Serve 起步](https://docs.tansr.com/getting-started/serve/) · [部署与鉴权](https://docs.tansr.com/serve/deploy-and-auth/) · [旧会话协议说明](https://docs.tansr.com/serve/v2-and-webhooks/) · [存储治理](https://docs.tansr.com/serve/retention-and-governance/) · [环境变量](https://docs.tansr.com/serve/env/)。在线页若仍展示旧版本例子，优先核对选定发行包的类型、合同和随包 Demo，登记差异。
