# 实现说明

## 连接方式

浏览器通过 HTTPS 登录自建中转，以 WSS 发出请求。Forge 的全局 Node 插件主动连接中转，再调用桌面现有 host connection。模型、账户、工作目录、工具执行与历史都来自本机 Codex。

当前协议是 Forge 0.8.x / API 6 / remote-chat v1，内置插件 ID 为 `forge.web-chat`。声明 `backend.node` 与 `remote.control`，默认停用；审阅并启用后才启动后端，未配置时保持离线。一个中转连接一台桌面，多浏览器共享该桌面的权限。

## 三类产物

- `dist/web`：React 页面、Markdown/代码/模块渲染和隔离的交互预览。
- `dist/relay`：Node 中转，依赖已打包，部署无需在程序目录安装 node_modules。
- `dist/plugin`：Forge 内置插件，交由宿主构建流程集成。面板脚本构建时内联以适配宿主 CSP。

云端更新只替换 web/relay；插件更新随 Forge 发行包交付。各分发目录保留依赖许可证。

## 历史和实时消息

历史按回合和消息分别分页；工具输出使用 `deferOutput`，展开后通过 `thread/items/read` 按需读取。每条消息保留原生 ID，完整结果覆盖增量状态，合法的重复 delta 不按文本去重。连接 epoch 改变或事件游标失效时重新读取历史和 pending。

页面支持命令/工具、文件差异、思考、计划、搜索、智能体动态、图片和交互问答。新增/删除文件的 diff 字段按完整内容渲染，修改文件按 unified diff 解析。模型、effort、Fast/Ultrafast 根据宿主返回的能力显示；切回标准速度时清除对应参数。

自动任务的完整 heartbeat 控制块从助手正文和复制内容中去除，保留正文；只有通知块且决定为 NOTIFY 时显示通知消息，支持 CDATA。DONT_NOTIFY 的空回复不生成消息卡片。流式回复隐藏尚未完成的控制块；代码示例和普通用户消息保留原文。

## 预览与附件

HTML、Mermaid 和原生 visualize 指令使用独立 iframe。预览是 opaque sandbox，不授予同源权限；聊天页面保持自身 CSP。图表可放大，主题随页面切换。

本机附件读取先确认路径来自该聊天的原生消息引用，再以 256 KiB 分块传输，上限 64 MiB。上传图片/文本单个约 600 KB，总计约 800 KB。生成图片只有 fileId 时不会将其拼成文件路径，而是提示到桌面附件库查看。

## 审批与权限

新会话由桌面宿主决定审批方式与工作区权限。已有会话使用输入框下方的审批选择器切换自动或人工审批，下一轮生效。切换保留原工作区权限。网页标题汇总所有会话中等待人工决定的请求，普通提问不计入。

支持普通命令/文件审批、requestUserInput、MCP 表单和 URL 确认。具有原生审批桥的宿主在 pending 与 server/request 中提供 `remoteApproval:{supported,reason}`，网页仅在 supported 为 true 时开放 Codex Apps 接受确认；false 表示整条请求在桌面处理，隐藏全部响应按钮。宿主根据原生请求提供可选的 `remoteApproval.acceptForSession`（命令、文件）或 `remoteApproval.persist`（MCP 表单的 `session` / `always`）；网页只按宿主明确提供的范围显示会话级、持久审批按钮。缺少这些字段的旧宿主继续使用单次审批。

所有响应仅由用户点击或提交表单触发，携带 `userConfirmed:true`；宿主保留实际执行、线程、账户和最终发送前授权检查。`item/permissions/requestApproval` 显示请求范围，允许响应为原 permissions 加 `scope:'turn'`，拒绝为 `permissions:{},scope:'turn'`。没有提供修改宿主安全配置或持久授权规则的远程接口。bootstrap 的 `approvalStatus` 或旧 `approvalMethods:[]` 表示适配未接通时，网页显示明确状态。

MCP UI 资源读取尚未开放；`mcpAppUi` / `mcpAppResourceUri` 的 `ui://` 界面提示桌面打开，网页呈现 content 和 structuredContent。

## 口令和状态

网页登录口令与设备令牌分别生成。中转配置持有设备令牌，网页登录口令以 scrypt 哈希和 salt 保存在独立状态文件中。

网页登录 Cookie 使用 Secure、HttpOnly、SameSite；接口校验同源。改密验证当前口令，写临时文件后原子替换状态文件，成功后撤销所有网页登录与浏览器 WSS，保留桌面设备连接。写入失败保持原口令。断线后不自动重放可能已送达的修改操作。

中转不保存聊天历史数据库；登录会话仅驻留内存。程序更新保留配置和口令状态，重启后浏览器重新登录。

## 部署

公开部署入口、目录、HTTPS/续期、桌面配对和更新备份见 [README 部署教程](../README.md#部署教程)。示例使用占位域名和文档 IP，部署者自行生成凭据。
