# 验证说明

## 可重复验证

构建仅需本仓库；完整测试需要兼容 API 6 的 `codex-forge` 源码放在同一父目录。详细命令见 [README 开发与验证](../README.md#开发与验证)。

- `npm run build`：构建网页、内置插件及中转。
- `npm test`：Node 测试。未配置 FORGE_NATIVE_CODEX 时，真实 app-server 用例跳过。
- `node --test tests/deployment.test.cjs`：验证生成配置的凭据分离、哈希匹配、拒绝覆盖、URL 约束及真实中转登录。
- `node --test tests/rendering.test.cjs`：验证原生模块、文件差异统计/行号、指令解析、来源链接与实时状态。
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
