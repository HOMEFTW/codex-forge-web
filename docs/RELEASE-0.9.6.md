# Codex Forge 网页聊天 0.9.6 / API 7

2026-12-08，与 Codex Forge 0.9.6 和官方客户端 `26.1201.5006.0` 配套。

- Computer Use 审批仅在原生请求声明相应模式时显示“允许本对话”或“始终同意此应用”，并按原生 `_meta.persist` 形状回复。
- 命令和文件审批仅在原生 `availableDecisions` 包含 `acceptForSession` 时显示“本次会话允许”。
- 选中旧会话时读取 Forge `remoteChat.usageSnapshot({threadId})`；网页在本地按运行端保留最近 512 个会话的用量，并继续吸收实时用量事件。
- 网页更新包已构建并通过自动化测试；服务器部署由管理员按部署教程更新。
