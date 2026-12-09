# 验证说明

## Forge 0.9.7 配套修复（2026-12-09）

- `node --test tests/thread-start.test.cjs tests/approval-scroll.test.cjs`：5 项通过，覆盖失效工作目录提示、草稿保留契约、桌面长历史和手机视口中的审批卡片底部定位。
- `FORGE_WEB_BUILD_DIR=output/approval-scroll/build-after npm run build`：网页、内置插件和中转构建成功；同一输出目录下的 `npm test`：101 项通过、0 失败，3 项需真实 Codex CLI / 原生 app-server 的集成用例按环境跳过。
- 使用本机模拟桌面连接执行真实浏览器流程：用户给出的普通 Markdown PDF 链接原样送入 `turn/start`；故意失效的默认工作目录触发可操作提示并保留草稿；改成存在的目录后成功发送。审批滚动在桌面长历史和 390 px 手机视口中检查卡片边界与滚动距离。
- 本地 Forge runtime 对应的 API 6 定向回归 19 项通过；Forge MSI/Portable 以及嵌入客户端的原生打包验证记录于 Forge 仓库 `docs/VALIDATION.md`。
- 未部署服务器或重启客户端；GitHub 发布状态以远端回读结果为准。

## Forge 0.9.5 配套构建（2026-12-08）

- 网页插件版本和 Forge 兼容范围同步至 0.9.5 / API 7；生产模型目录移除了测试模型指令。
- `npm run build` 使用独立输出目录 `output/web-build-20261208` 构建成功，共生成 19 个文件。此次协调未重跑 Node 测试；各项 UI 和会话修复沿用其原有记录。
- 源码推送与服务器部署是不同操作；本次只构建并准备 GitHub 源码更新。

## 可重复验证

构建仅需本仓库；完整测试需要兼容 API 7 的 `codex-forge` 源码放在同一父目录。详细命令见 [README 开发与验证](../README.md#开发与验证)。

- `npm run build`：构建网页、内置插件及中转。
- `npm test`：Node 测试。未配置 FORGE_NATIVE_CODEX 时，真实 app-server 用例跳过。
- `node --test tests/deployment.test.cjs`：验证生成配置的凭据分离、哈希匹配、拒绝覆盖、URL 约束及真实中转登录。
- `node --test tests/rendering.test.cjs`：验证原生模块、文件差异统计/行号、指令解析、来源链接与实时状态。
- `node --test tests/approval.test.cjs tests/rendering.test.cjs tests/thread-list.test.cjs tests/history.test.cjs`：验证审批能力和权限范围显示、自动任务通知投影、项目旧目录聊天和混合分页、历史更新。
- 设置 `FORGE_NATIVE_HOST_MODULE` 后运行 `node --test tests/approval-integration.test.cjs`：通过隔离中转、插件、官方 RPC 序列化和原生 manager/router 验证 CU 后台审批事件、显式确认、重复响应失效和本回合权限拒绝。未设置时跳过。
- `node scripts/verify-web-assets.cjs https://chat.example.com`：读取自己的服务器资源，与当前 dist/web 比对。
- `node scripts/verify-desktop.cjs THREAD_ID`：使用管理员本地配置，通过已有桌面连接只读验证指定真实历史，不发送模型请求。

生产验收不运行会替换设备连接的测试夹具。完整原生测试使用隔离数据目录与本地模型响应；应在开发环境运行。

## 已验证范围

2026-11-27 的功能开发验证覆盖：

- 历史跨回合/消息分页、deferOutput/items/read、模型/effort/Fast→标准、发送/追加/停止。
- 连接生命周期、面板按钮/Enter 保存、重连重新读取配对、默认停用、Forge CSP/SDK。
- 登录鉴权、Secure Cookie、同源检查、浏览器隔离、断线不重发、改密持久化与会话撤销。
- 原生附件引用约束、完整字节分块传输、图片及可视化路径解析。
- 工具/命令、文件增删改、计划、搜索结果、MCP 内容、原生指令及实时更新。
- 浏览器中的 HTML 交互、Mermaid、图片放大、问答回复、深浅主题及360/390px布局。

该阶段完整套件记录为23项通过；随后发现原生新增文件的内容统计问题，增加回归并修正，受影响的6项渲染测试通过。实际网页的新增文件卡片也核对了统计和行号。正式桌面连接曾完成9项只读检查；这仅证明当次环境，部署者应自行运行对应验收。

## 公开部署教程与模板

公开化改动将部署脚本中的个人目标替换为参数，新增 systemd/nginx/续期模板；配置生成器分开存放口令哈希和设备令牌。插件两处示例 URL 改为 chat.example.com，行为和权限保持。

本轮已执行：

- npm run build 成功。
- deployment、panel、package、connector 共7项针对性测试通过。
- 5个 shell 脚本通过 bash -n。
- README 内14个 shell 命令块通过语法解析。
- README 和部署模板扫描未发现开发者个人生产地址或本机路径。

发行流程随后验证了无历史输出的干净源码：使用已提交 Forge HEAD 的 git archive 和网页仓库可见源码，不复制 output、凭据或 dist，复用已安装依赖；构建成功，插件四个 SHA 与交付一致，完整测试26/26通过、0失败、0跳过，包含真实原生 CLI 与本地 provider。原生测试的合成模型 fixture 已纳入源码，消除了对私人输出目录的依赖。

通用安装脚本尚未在全新 Linux 服务器完整执行；没有因编写教程再次更新生产服务或签发证书。Linux 部署仍需检查 systemd 状态、nginx -t、HTTPS、证书续期模拟、实际网页登录及桌面在线。

## 2026-11-28 网页通知与审批修复

- 构建成功，渲染/审批/项目列表/历史定向测试20项通过，包含新审批元数据下仅提供单次授权、旧协议仍保留会话授权的回归。
- 原生审批跨中转与插件的集成测试1项通过，无跳过；使用固定 SHA 的官方宿主源码、真实审批方法和 RPC 库，底层连接隔离。
- Chromium 中验证5次手动点击：原范围本回合授权、拒绝不授权、MCP 确认、错误后手动重试；渲染不触发回应，桌面专用请求没有响应按钮，390px 页面无横向溢出。
- 真实历史的9条助手回复已验证无裸 heartbeat 标签；网页更新后的 HTTPS 与9个静态资源 SHA 一致。
- 工具和命令卡片缩小留白，折叠宽度随内容收缩，展开恢复详情宽度。Chromium 验证示例卡片由约732×77px缩为259×46px；390px手机布局约257×46px，无横向溢出，工具和命令详情均可展开。最终审批/插件打包6项针对性检查通过。

本轮网页静态脚本已更新。上述审批验收在隔离环境中进行；运行中的旧客户端审批尚未接通，也没有当前真实 CU 待审批请求，因此不将隔离测试表述为生产 CU 已审批成功。审批桥的本机安装及重启由宿主任务交付。

### 同日追加：回合结束状态与默认折叠

- 已复现较晚的 turn/start 回应覆盖 turn/completed 通知，导致回答完成后仍显示处理中。修复后实时回合通知优先，重连及事件重置会重新读取最新回合状态，切换聊天后的旧回应不改变当前聊天。
- 没有摘要的历史思考记录不再显示“正在思考”；收到单条思考结束通知后也会结束该条运行标记。
- 按后续反馈，工具和命令卡片恢复统一宽度，保留紧凑高度；文件修改卡片、单文件差异和回合差异默认折叠。
- 构建成功，渲染/历史/审批/项目列表定向23项通过。Chromium 实际运行网页与隔离 WebSocket 服务，验证快速完成、延迟历史响应、事件重置、断线重连及切换聊天5种时序；全部通过。
- 桌面测试中工具、命令和文件卡片宽度均为732px，390px手机视口内均为362px；工具/命令高度约45px。无横向溢出，折叠的工具输出和文件差异可点击展开。上述浏览器检查使用合成内容，没有发送真实模型请求。

### 同日追加：网页锁定

- 右上角锁形按钮隐藏聊天并通过现有退出接口撤销网页登录，解锁使用原访问口令。页面内存保留当前聊天与草稿，刷新后保持锁定。
- 构建成功，relay/password 相关8项测试通过，包含撤销当前网页登录、拒绝复用旧会话、保持设备及其他独立登录在线。
- Chromium 使用真实中转鉴权和隔离设备验证：隐藏聊天、错误口令拒绝、正确口令解锁、草稿恢复、任务仍运行、刷新保持锁定、退出请求失败时仍保持本页锁定。390px手机布局无横向溢出，锁定按钮触控区域40×40px。


## 2026-11-29 双向文件传输

- 输入框新增“传输文件”面板，支持任意格式、单文件 64 MiB、256 KiB 分块，上传后加入聊天草稿，以及下载已上传文件和当前已加载消息引用的文件。
- 插件仅追加自有 transfer/create、write、finish、cancel、list、read 方法和 bootstrap.fileTransfer 元数据，API6、manifest 与权限保持。上传路径由插件产生，浏览器仅提供原文件名；聊天下载沿用原生消息引用检查。
- 10项传输/原附件/connector针对性回归通过：二进制和空文件、同名隔离、重启保留、非法文件名/ID/分块/大小/偏移、取消和异常清理、进程退出未dispose后的新实例恢复。未完成目录的恢复仅识别专用UUID和精确临时布局，保留完成文件与未知内容。
- 最终bundle的真实relay集成和真实Forge CSP两项测试通过；鉴权浏览器连接经中转到插件上传/下载1 MiB以上随机二进制，验证逐字一致、原生引用下载、越权拒绝、取消清理，模型请求为0。
- Chromium验证桌面黑夜及手机白天模式：文件选择、批量上传、加入输入框、上传文件下载、聊天文件下载、进度与取消、关闭面板继续传输、锁定取消及解锁后列表恢复、刷新后完成文件可见。360px/390px视口无横向溢出；实际下载与源文件SHA256相同。
- 宿主任务独立通过真实ForgeBackendManager/worker的5项定向测试，包含1 MiB+7往返、reconnect清理、Windows taskkill后恢复、完成文件重载后可读、配对不变，模型请求为0。

- 正式0.8.1客户端以可恢复热更新载入新backend，保持主进程、配对及其他插件；发行源清单同步0.8.2/API6。香港时间2026-11-29 10:33，实际HTTPS浏览器协议→生产中转→正式插件的700,031字节随机文件往返通过，SHA256一致、完成文件可列出、取消部分上传通过，生成的测试文件已精确清理，模型请求为0。
- 公网9项静态资源SHA、TLS与预览CSP核验通过。浏览器隔离预览及测试服务已关闭。生产验收记录保存在私有output/file-transfer-production-verification.json，不包含口令或设备令牌。


### 同日追加：侧栏入口与加号上传

- “传输文件”入口移至侧栏外观按钮上方，手机侧栏同样按上下顺序排列；输入框仅保留加号附件入口。加号、拖入与粘贴文件复用分块传输，取消文件类型过滤及原600 KB限制，单文件仍最大64 MiB；上传完成自动加入原聊天草稿，支持的图片使用原生localImage输入。
- 构建及7项传输/最终bundle真实relay测试通过。新增回归覆盖含空格/百分号/井号/方括号的文件路径在消息引用中可还原，以及图片输入类型。
- Chromium实际文件选择批量上传 ZIP、PDF、PNG，验证自动加入附件、传输面板可下载且SHA一致、上传完成前禁止提前发送、上传中切换聊天后附件仍留原草稿。桌面及390px手机按钮在外观按钮正上方；360px/390px无横向溢出，无pageerror。
- 此次只修改前端和说明，插件四文件摘要保持0.8.2冻结值，沿用之前真实生产文件链路验收。


## 2026-11-30 API 7、右侧栏与截屏

- 当前目标为 Forge 0.9.0 / API 7。内置网页聊天增加 web.register / web-plugins v1、desktop.capture / desktop-screenshot v1，移除独立侧栏声明，仍默认停用并要求桌面审阅。
- 最终 Node 全套 70/70 通过，0 跳过。设置 FORGE_NATIVE_CODEX 为已核验的 26.1120.5083.0 官方 CLI、FORGE_NATIVE_HOST_MODULE 为对应官方 host 模块；原生测试使用隔离数据与本地响应。验证包含真实 ForgeAPI5→BackendManager→worker→RemoteChat 的预测、插件、截图桥，没有付费模型请求。
- 预测控制器及两个集成测试验证共享采样、独立取消、context 返回后持久上下文、定向事件和身份覆盖。Chromium 验证 Tab/手机点击仅填草稿、Enter 不发送未接受建议、Esc、迟到结果、合成 IME、390px 布局、锁定释放。未测试物理 IME 或真实在线模型预测质量。
- API7 插件资源校验完整 SHA-256，独立 opaque iframe 不具备网络或表单导航。真实浏览器打开10个内置页面和1个第三方 SDK 示例，360px 均无横向溢出，无 pageerror。记忆创建/编辑/读回/原生 confirm 删除、待办完成及 personal/chat 范围、画布创建/编辑/重开选择恢复、三个设置页保存/读回/恢复、第三方存储/后台/跨标签同聊天事件、停用撤销及关闭句柄释放通过。
- 右侧栏支持子代理/插件切换、电脑并排和宽度切换、手机抽屉。子代理显式查询 sourceKinds、ancestorThreadId 以及已归档/当前两路分页；本地测试覆盖主子关系、旧source结构、fork不误判、缺父记录、嵌套排序。浏览器验证跨会话通信正文、返回父会话、嵌套与归档子代理，后台启动/结束同步左、右状态，无需点击后台会话；较迟的列表响应不会抹去实时状态。
- 截屏经鉴权网页→中转→最终 connector→真实 worker→DesktopScreenshot 服务验证。浏览器使用标注为合成的有效 JPEG，验证解码、放大、下载字节SHA一致、桌面/手机按钮顺序、关闭丢弃迟到结果、断线不重试、锁定清除和解锁恢复。没有读取实际用户桌面；正式主屏捕获需安装配套客户端后验收。
- 此轮无 Git 提交、推送或发行操作；正式桌面安装和配对由宿主任务负责，尚未切换到本轮预览包。公网资源状态另在完成部署后记录。

- 香港时间 2026-11-30 10:04 已更新现有服务器的 web + relay 并保留旧程序/配置备份；服务健康检查通过，现有正式 API6 设备自动恢复连接。HTTPS 登录、5个模型、50条会话列表页、指定会话/回合/消息历史及 pending 的只读验收通过，发送模型请求为0。API7新能力尚未在正式桌面启用，仍待完整配套客户端切换。
- 公网11个静态资源与最终本地构建SHA逐项一致，HTTPS证书验证及预览/插件iframe专用CSP检查通过。
- 宿主会话回传最终截图版全套710/710通过，四个网页插件产物摘要已核验合入。官方运行时的最小及完整隔离客户端截图探针均在业务脚本前退出，未读取或保存真实桌面图片；这尚不能确认Windows实屏采集。配套安装包因宿主另行整合离线插件而继续准备，本轮不提供旧预览包作为最终安装候选。

## 2026-11-30 会话列表、通信方向及过程折叠修复

- 左侧最近、项目、搜索和归档统一只请求交互会话，额外按子代理元数据过滤；右侧仍保留分层子代理列表。Guardian 与其他子代理打开时使用 thread/read + 分页历史，不再自动 thread/resume。
- 通信卡片区分接收/发送，显示来源或目标与“本会话”的方向；目标为当前会话时不再显示“发往其他会话”。两正式会话只读检查记录了字段和方向，未发模型请求；不据此声称复现了用户截图的具体历史条目。
- 已完成回合的中间过程默认折叠；运行时展开，完成通知后收起，用户可再次展开。最终回复、用户消息、通信卡片及审批仍直接可见，旧历史无 phase 的回复保持可见。
- SDK panels.close 只允许关闭当前面板 ID；网页 capabilities 投影仅去掉该本地动作的 denied 项，其余桌面限制不变。真实 SDK/iframe 验证错误 ID 被拒绝、正确关闭后宿主 handle 数回到 0。
- npm run build 成功；完整 node --test --test-concurrency=2：78/78 通过，0 跳过，包含官方隔离 app-server、本地 provider 与真实宿主 worker。日志 output/web-fixes-tests.log。
- 浏览器桌面 1440px / 手机 390px 通过：主会话列表无子代理、Guardian 只读历史、右侧嵌套归档子代理、后台转圈状态、收发方向、过程自动/手动收起和最终回复保留；无 pageerror、手机无横向溢出。截图及脚本 output/playwright/verify-subagent-fixes.cjs、turn-process-collapsed-*.png。
- 上线后 HTTPS/CSP 及 11 个静态资源 SHA 与本地构建一致；正式连接只读验证主会话第一页 50 条、子代理 0 条、模型请求 0。当时没有活动 Guardian 记录可复验，Guardian 错误的修复证据为原生形状夹具和真实浏览器，不声称对当次截图会话完成生产复现。服务器备份 /opt/forge-web/backups/web-update.BWiiar；汇总 output/web-fixes-verification.json。冻结 connector 四文件逐 SHA 未变，未修改正式客户端。

## 2026-11-30 调试截图折叠修复

- 原生 imageView 表示 Codex 查看过的图片，已加入中间过程类型；用户上传图片与最终回复中的图片保持直接展示。
- 新增回归先复现调试截图落在过程之外，修复后 transcript/rendering/history/web-plugins-integration 共 21/21 通过，日志 output/debug-image-fold-tests.log。复用上一轮 78/78 全量证据，本次没有重复声明全量测试。
- 真实浏览器 1440px/390px 验证：已完成历史截图默认隐藏、运行时可见、完成事件后隐藏、重新展开可解码显示 960×540 合成测试图，最终回复可见，手机无横向溢出，无 pageerror。脚本 output/playwright/verify-debug-image-fold.cjs。此验证不涉及真实桌面采集。
- 已上线并核验 HTTPS/CSP 与 11 个静态文件 SHA；app.js 为 8a185ceff6f93e41f1cd2b925b21e9bb8ae5977ff9291df1b2f9f434b754bd24，服务器备份 /opt/forge-web/backups/web-update.csPXfs。connector 四文件 SHA 未变，未修改正式桌面或配对。汇总 output/debug-image-fold-verification.json。

## 2026-11-30 会话通信纳入过程折叠

- 按用户追加要求，会话之间发出的工具消息和收到的原生 delegation 消息均进入中间过程，完成后默认折叠。仅严格识别原生通信封装，普通用户输入、代码块里的封装示例、最终回复和待确认交互继续直接显示。此规则替代前一轮通信卡片保持展开的行为。
- transcript/rendering/thread-message/history 定向 22/22 通过，新增用例先复现收发消息未分组，再验证双向消息合并、普通输入与示例保留；日志 output/communication-fold-tests.log。
- 浏览器 1440px/390px 验证双向历史默认折叠、运行中展开、完成通知收起、手动展开、来源/目标跳转和接收方历史折叠，最终回复仍可见；无 pageerror、无手机横向溢出。脚本 output/playwright/verify-communication-fold.cjs。
- 已上线，HTTPS/CSP 与 11 静态资源 SHA 核验一致；app.js 为 2c16866ee5f5981458f9b1bcdaac36e69a832f2ec44812c4f569f03576bb8cb0，备份 /opt/forge-web/backups/web-update.lQ96c0。汇总 output/communication-fold-verification.json；connector 四 SHA 未变，正式客户端未改。

## 2026-11-30 右侧面板三档宽度

- 保留普通与加宽两档，新增占满会话列表右侧区域的第三档，按钮按普通→加宽→全宽→普通循环。左侧会话列表关闭时，全宽占满图标栏右侧区域；手机保持原全屏抽屉。
- npm run build 成功。真实浏览器在 1600px 测得普通 560px、加宽 820px、全宽 1292px（左边缘紧邻 250px 会话列表）；关闭列表后全宽 1542px。1000px 下保留会话列表并占满剩余 692px，390px 手机抽屉无横向溢出。
- 切换三档保留同一插件 iframe 的未保存输入及聊天草稿；恢复普通或关闭面板后聊天区恢复；全宽下打开子代理会恢复普通宽度以显示聊天。原画布展开/返回右栏按钮仍兼容。浏览器无 pageerror。脚本 output/playwright/verify-sidebar-widths.cjs，截图 sidebar-three-sizes-*.png。

## 2026-11-30 左侧工具按钮调整

- 移除左侧图标栏的 Forge 插件入口，保留聊天右上角插件入口。锁定网页从右上角移至获取截屏上方，手机侧栏同步顺序。
- npm run build 成功；真实浏览器 1600px 与 390px 验证按钮顺序、锁屏后输入口令解锁和草稿保留，右上角插件可打开。390px / 320px 侧栏无横向溢出，无 pageerror；脚本 output/playwright/verify-nav-layout.cjs。
- 手机底部改为两行：连接状态与刷新在第一行，锁屏、截屏、传输、主题、设置在第二行等宽排列；按钮最小点击高度 44px。移除原来将工具竖排挤入状态行的样式。390px / 320px 竖屏与 640×360 横屏均通过，桌面恢复后无重复按钮。最终构建后复验右侧三档、插件输入及聊天草稿保留通过。
- 三档宽度与最终按钮布局已统一上线。HTTPS、iframe CSP 与 11 个静态文件 SHA 均核验一致；app.js 为 9a0ad458daf46479d10e19976b2c2c71341c9fd9d09c8b53823a0b0e2457ebb1，服务器备份 /opt/forge-web/backups/web-update.mzquBW。汇总 output/nav-layout-verification.json 与 sidebar-widths-verification.json；connector 四 SHA 未变，正式桌面未改。

## 2026-11-30 多 API Key 来源配套（0.9.1 本地）

- 模型菜单按来源选择，再点击模型生效；来源与模型同名时身份保持独立，来源名含分隔符可正确展示，同名来源加序号。当前选择与子代理历史使用目录友好名称；旧无 metadata 的 alias 只在显示层解析，调用保留完整 alias。
- 新增 models 与 model-sources-integration 回归，覆盖默认与两个来源、分页、脱敏字段、完整 model/collaborationMode/effort/tier 原样传递，以及停用、删除和跨 Key 压缩错误不会代选或重试其他来源。新增历史友好名称渲染回归；连接路径经过最终 connector 与真实 Forge API manager/worker，原生上游为本地可控夹具。
- npm run build 成功。完整 node --test --test-concurrency=2：86/86 通过、0 跳过；包含官方隔离 app-server 与本地 provider、原生审批 manager/router 和真实 Forge worker。环境使用已核验官方 26.1120.5083.0 CLI 与对应宿主模块；日志 output/model-sources-tests.log。首次完整运行的两项失败来自 package/panel 测试写死 0.9.0，改为读取宿主配置后已全量通过。
- Playwright 1440px / 390px 验证：同一会话默认→Key1→Key2→默认、完整 alias、思考/速度按能力调整、来源名、历史名、失败草稿保留、停用/删除不代选、压缩错误提示及旧普通目录；无 pageerror 或手机横向溢出。脚本 output/playwright/verify-model-sources.cjs，截图 model-sources-{desktop,mobile}.png。
- plugin.json 的版本与 Forge 兼容版本同步 0.9.1，API7及权限不变；backend、panel、notices 与前轮逐字一致。四 SHA 已冻结交付宿主本地候选包，记录 output/model-sources-plugin-sha256.json。
- 本轮仅本地实现与隔离验证，推理使用合成替身或本机 provider，无真实计费请求；未部署公网、操作 Git、发布、安装或重启正式客户端。汇总 output/model-sources-verification.json。

## 2026-11-30 0.9.1 网页部署

- 按用户明确授权于香港时间 15:40 完成多来源网页更新，备份 /opt/forge-web/backups/web-update.Z6ROsJ；服务健康检查通过。复用已完成的 86/86 本地验证，部署前重建且四个 connector SHA 与已交付产物一致。
- 公网 HTTPS、页面/插件预览 CSP 与 11 个静态资源 SHA 全部核验一致。app.js：0b7946faf8f11a13bd6daa60e0f1ab5482777188c0a9978f4d050698fa84163d；app.css：073bd0fb7ac71b34684e7eca8b1c5ff7c5a814d1f12dd3a0312c9df881855901。
- 通过现有桌面连接只读验证 HTTPS 登录、安全 Cookie、WSS、API7 bootstrap、5 个模型和 50 条会话列表。当前目录未返回额外来源 alias 或 modelSource 元数据；多来源的生产使用仍需本机 0.9.1 与来源配置。零模型请求，正式桌面、配对及安装不变。
- 汇总 output/model-sources-deployment-verification.json；源码提交与发行由宿主会话统一处理。

## 2026-11-30 原生接收消息封装修复

- 用户截图对应的真实历史条目为 functionCallOutput，name=send_message_to_thread、namespace=codex_app，信封位于 output。原渲染只从 userMessage 识别接收信封，导致此条目落入普通工具结果并显示原始标签。现仅为这一已核实的工具/命名空间解析完整信封，复用接收卡片、来源跳转和原有过程折叠；其他工具与代码示例保持原样。
- 新回归先复现两项失败，再修复；function-output-delegation/thread-message/transcript/rendering/history 共 26/26 通过。复用来源功能的 86 项全量记录，本次没有重跑全量。构建通过，connector 四 SHA 未变。
- 只读取得用户截图所在会话的 8 条同类型消息，包含截图正文；用修复后的渲染器逐条核验显示接收消息且隐藏信封标签。私人原始消息只保留在忽略的 output，不纳入仓库。
- 真实浏览器 1440px / 390px 验证：已完成历史默认折叠、展开显示接收卡片、运行中展开、完成事件后收起、最终回复保留、来源跳转、手机无横向溢出和无 pageerror。脚本 output/playwright/verify-received-output.cjs。
- 香港时间 15:48 已部署，服务健康、HTTPS、CSP 与 11 静态资源 SHA 核验通过；app.js 为 b2aa914ac38bd1986f29b45f6c65f63129bcfd3928a42244286299fd1b73455e，备份 /opt/forge-web/backups/web-update.nJtEhM。报告 output/function-output-delegation-verification.json。没有发送模型请求、变更桌面安装或配对。

## 2026-11-30 0.9.2 非 GPT 思考档位配套

- 核对现有菜单直接读取 `supportedReasoningEfforts`，默认值与模型切换按目录能力处理，未限定模型名称；`none/minimal/low/medium/high/xhigh/max/ultra` 均已有显示标签。本轮无需修改前端或 connector 业务，插件 version/compatibility 同步 0.9.2，API7、权限与其余三个插件文件逐 SHA 保持一致。
- `npm run build` 成功；`node --test tests/models.test.cjs tests/model-sources-integration.test.cjs` 共 7/7 通过、0 跳过。新增非 GPT 模型的八档、按模型限制与 `none` 默认值验证；通过隔离 relay、最终 connector、真实 Forge manager/worker 验证完整 alias、effort 和计划模式参数原样传递。原生上游使用可控夹具，无付费请求。
- 宿主版本同步到 0.9.2 后，`node --test tests/package.test.cjs tests/panel.test.cjs` 2/2 通过，覆盖真实 registry 的版本匹配、初始停用、pluginResponse/CSP 与 SDK 按钮绑定；日志 `output/release-092-package-tests.log`。
- Chromium 在 1440×960 / 390×844 分别逐项点击八个档位，16 次合成回合的模型及档位参数均匹配；同一会话保持，切到仅支持 low 的模型后只显示“低”，菜单无越界、页面无横向溢出或 pageerror。脚本 `output/playwright/verify-reasoning-092.cjs`，证据 `output/release-092-browser.json`。
- 香港时间 16:39–16:40 完成授权部署核对：线上 11 个静态文件与本次构建逐 SHA 一致，relay 与 notices 同样一致，服务健康、nginx 配置、HTTPS 与 CSP 均通过。因部署内容无变化，本轮保留现有服务，无重复上传、覆盖或重启，也未新增无变化的备份。
- 通过现有生产连接只读核验 HTTPS 登录、安全 Cookie、WSS、API7、8 个模型（3 个额外来源）和 50 条会话列表。该结果仅反映当次目录；新增档位及自动审批路由以配套桌面升级后为准，本轮未安装、重启桌面或发起生产自动审批/模型请求。
- 汇总 `output/release-092-verification.json`；插件四 SHA 为 `output/release-092-plugin-sha256.json`。此前 86 项完整测试和通信卡片 26 项回归保留复用，本轮未重跑全套。

## 2026-11-30 复制对话桌面深度链接

- 聊天右上角菜单在“从此聊天分支”后新增“复制对话深度链接”，复制 `codex://threads/<当前对话ID>`，复用已有复制组件；成功显示“已复制”，失败后可重试。
- 15 项渲染回归通过。真实 Chromium 1440×960、390×844 验证实际剪贴板、切换对话后的 ID、失败重试及菜单无横向溢出；页面错误为 0。
- 已原子热替换线上 app.js 并保留旧文件备份，11 个公网静态资源摘要与当前构建一致。线上实际选择“Codex Forge客户端”并复制，剪贴板中的真实会话 ID 核对通过。网页服务 PID 1555199 保持。
- 正在运行的 Forge 0.9.2 主进程 PID 31612 保持，已安装网页插件四个文件与本次构建逐字一致。此项功能通过网页资源热更新生效，客户端连接、真实会话和历史读取正常，模型回合启动数为 0。
- 本轮未改客户端核心或公开接口。私有验证记录：`output/copy-thread-link-verification.json`；菜单截图及浏览器验证脚本位于 `output/playwright/`。

## 2026-12-03 服务器 Codex CLI

- 服务器模型目录更新已完成：网页端和 CLI 的 `model/list` 均返回 `gpt-6-astra`、`gpt-6.2-astra`、`gpt-6.1-sol`、`gpt-6.2-sol`、`gpt-6.1-terra` 五项；真实浏览器 1440px / 390px 逐项核验低、中、高、极高、最高、Ultra，以及标准、Fast、Ultrafast，无横向溢出和 pageerror。证据为 `output/playwright/server-model-menu-verification.json` 与对应截图。
- 更新包通过 SHA 校验后部署，服务器 `forge-web`、`forge-web-codex`、`nginx` 均 active，Codex CLI 0.172.0 保持启用；模型目录和 runner 的线上 SHA 与构建产物一致，旧运行端备份为 `/opt/forge-web/backups/codex-runtime.dIZ8TT`。配置已指向 `/var/lib/forge-web-codex/.codex/models.json`。
- `gpt-6-astra` 使用低档完成一次真实 Responses API 短回合并返回 completed，测试会话随后归档；证据为 `output/production-gpt6-astra-verification.json`。这项真实请求可能计入服务商额度。
- `node --test tests/codex-runner.test.cjs tests/models.test.cjs tests/model-sources-integration.test.cjs tests/native.test.cjs`：7/7 通过、2 项既有真实运行测试跳过；使用本机 CLI 二进制的真实 runner 回归 1/1 通过。原有 `dist` 产物被本机进程锁定，直接 `npm run build` 无法覆盖；同一构建脚本输出到隔离 `dist-check` 后成功并用于部署，`git diff --check` 通过。
- Forge Web 中转为每个浏览器窗口分别选择本机或服务器，隔离请求、回复和事件；本机断开时不会把任务转发给另一端。Playwright 在 1440 和 390 像素宽度检查了 `Codex` 和 `Codex CLI` 菜单、会话隔离、草稿恢复及服务器回复。
- 服务器安装官方 Codex CLI 0.172.0，独立 systemd 服务已启用。生产 HTTPS 登录后，桌面和 CLI 的 bootstrap 及历史接口均可读，未登录的服务器 WebSocket 升级返回 401。CLI 用标准输入输出，不增加公网端口。首轮部署备份：`/opt/forge-web/backups/codex-runtime.qdhaVr`。
- 官方 CLI 与本地 Responses 模拟服务通过 9 项针对性回归。其中流式回复和历史回读在生产 Linux 主机上的隔离 systemd 环境再次通过；随后沿用本机 Codex 的现用 Responses 配置接入服务器，网页切换到 `Codex CLI` 后真实发送固定测试句，收到 `SERVER_CODEX_REAL_OK`，刷新网页并重新打开该服务器会话后历史仍可读。该验证使用一次真实服务商请求，未把密钥写入仓库。
- 官方 CC Switch 桌面版要求图形界面；按其服务器建议安装社区 `SaladDay/cc-switch-cli` v5.11.4 Linux x64 发布包到 `/usr/local/bin/cc-switch`。本机下载包的 SHA-256 为 `6c165ca6461f200aea1f739e4dad3be3ebacd21de864895679046ca99cd44024`，服务器端 `cc-switch --version`、`--help` 及隔离配置目录下的 `provider list` 均通过；未额外启动代理或 systemd 服务。
- 当前本地 Forge 载入 0.9.3 时，原有两个桌面插件打包检查会因该插件声明的 0.9.2 兼容范围失败。本次未修改或部署桌面插件。
