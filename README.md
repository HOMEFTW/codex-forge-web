# Codex Forge 网页聊天

通过自己的 HTTPS 网页访问本机 Codex：查看历史、继续聊天、选择模型与思考强度、切换 Fast、查看工具执行并处理支持的审批。模型调用和文件操作仍由桌面客户端完成。

本项目配套 **Codex Forge 0.9.6 / API 7**，官方客户端基线为 `26.1201.5006.0`。网页聊天已内置在 Forge 中，首次安装默认停用；在插件管理中审阅权限后启用。详见 [0.9.6 配套说明](docs/RELEASE-0.9.6.md)。

```text
手机 / 电脑浏览器 ── HTTPS / WSS ── 自己的云服务器
                                      ↑ WSS 主动连接
                                本机 Forge / Codex
```

本机保持运行并联网，通常无需在家用路由器上开放端口。当前每个中转配置连接一台桌面；多个浏览器共享这台桌面的聊天和权限，并非多用户隔离服务。

### 在本机与服务器之间切换

部署服务器运行端后，点击左上角 **Codex**，选择 **Codex CLI（服务器）**。网页会记住所选运行端。服务器有自己的工作目录、历史和 Responses API；本机关机时仍可使用服务器。现有网页口令和本机 Forge 配对照常使用。

服务器默认工作目录为 `/var/lib/forge-web-codex/workspace`。可在工作目录菜单中选择其下的其他目录。服务器支持文本聊天、历史、停止和受支持的命令审批；Forge 插件、桌面截屏和网页附件入口随本机运行端显示。

服务器发布包带有独立模型目录，当前开启 `gpt-6-astra`、`gpt-6.2-astra`、`gpt-6.1-sol`、`gpt-6.2-sol` 和 `gpt-6.1-terra`；每个条目提供低、中、高、极高、最高、Ultra 思考档位，以及标准、Fast、Ultrafast 速度档位。实际额度和服务商可用性仍由 Responses API 决定。

已有 Linux 部署可使用 `scripts/deploy-codex-runner.sh` 安装独立运行端。它接收包含 `dist/web` 和 `dist/relay` 内容（解压到 `web/`、`relay/`）及 `forge-web-codex.service` 的发布包，安装固定版本的官方 CLI，保留上一版网页和配对配置。运行端通过本机中转连接，CLI 使用标准输入输出。配置 Responses API 时，通过 SSH 将包含 `base_url`、`model`、`api_key` 的私有 JSON 从标准输入传给 root 执行的 `scripts/configure-codex-provider.cjs`。Key 保存在仅 root 可读的 `/etc/forge-web-codex/provider.env`；更新配置会重启服务器运行端。

## 功能

- 历史与归档、搜索、项目筛选、新聊天、重命名、分支、流式回复、追加与停止；聊天右上角菜单可复制 `codex://threads/...` 桌面深度链接，用于跨对话引用与通信。
- 模型、思考强度、Fast/Ultrafast 按桌面可用能力显示；默认与计划模式。
- 命令/工具/思考卡片、文件差异、计划、搜索结果、图片、审批问答、HTML/Mermaid 及原生可视化预览。
- 白天/黑夜主题、手机布局、每个聊天独立草稿、网页登录口令修改与页面锁定。
- 双向文件传输：任意格式、单文件最大 64 MB，分块上传/下载、进度、取消及上传后加入聊天。

点击右上角的锁形按钮可立即隐藏聊天并退出当前网页登录，输入原访问口令后解锁。本机任务继续运行；不刷新页面直接解锁时，会恢复当前聊天及草稿。

侧栏白天/黑夜按钮上方的“传输文件”（双向箭头）打开文件面板。选择文件后会保存到运行 Codex 的电脑，点击“加入聊天”把本机文件链接加入输入框，发送后 Codex 可按指令读取。下载区列出已上传文件，以及当前聊天已加载消息中的本机文件引用；更早的文件可先在聊天中加载历史消息。输入框中的加号也支持任意文件格式（单文件最大 64 MB），上传后自动加入当前聊天附件；PNG、JPEG、WebP 和 GIF 保留图片输入方式。拖入和粘贴文件使用同一上传流程。

文件传输需要带 `fileTransfer.version: 1` 能力的网页聊天插件；旧插件会显示更新提示。网页与 `dist/plugin` 应配套更新，仅更新服务器静态页面不会升级本机插件。内置插件更新走 Forge 的正常更新和权限审阅流程。

上传文件保存在本机配对文件旁的 `transfers/<随机编号>/files/<原文件名>`，默认是 `~/.codex/forge-web/transfers`；同名文件分开保存，完成文件跨重连和插件重载保留。备份时可连同该目录备份，释放空间可在本机删除相应编号的目录。服务器只转发分块，不保存上传文件。关闭面板后传输继续；锁定页面会取消尚未完成的传输，断线遗留在 15 分钟无活动后清理，插件下次启动也会清理明确未完成的残留。完成的文件保持保留。

网页覆盖主要聊天功能。工作树管理、终端、语音和插件安装、启用及权限审阅仍在桌面操作；MCP 的 `ui://` 专用界面提示到桌面打开，网页展示其文字和结构化结果。支持审批桥的 API 6 宿主可转发 Computer Use 等 MCP 确认和本回合权限申请，网页按每条请求的 `remoteApproval` 能力显示按钮。账户验证等桌面专用请求会显示原因；旧宿主未接通审批时，网页会明确提示。

## 多 API Key 模型来源

多来源选择需要配套 Forge 0.9.1 / API 7。升级桌面并配置来源后，网页会按本机返回的目录显示可用模型；旧桌面继续显示原有模型菜单。

先在桌面的“Fast 与模型配置 → 设置 → 多个 API Key”中配置来源、获取或填写模型，再按桌面提示重启以刷新模型目录。网页打开输入框的模型菜单，选择“模型来源”，再点击该来源下的模型，即可继续当前聊天。默认来源沿用桌面的订阅或默认 API；同名模型按来源区分，同名来源附加序号。思考与 Fast/Ultrafast 继续按所选模型返回的能力显示。

Forge 0.9.2 支持为额外来源的每个模型配置思考档位，包括非 GPT 模型。在桌面来源设置中按服务商实际支持情况勾选 `none / minimal / low / medium / high / xhigh / max / ultra`，刷新模型目录后，网页菜单会显示对应选项并原样传递选择。不同模型可使用不同档位，具体支持情况取决于上游服务。

网页升级与桌面升级分别进行。新增思考档位和“帮我审批”的模型/Key 路由由桌面实现，网页沿用完整模型标识；使用这些宿主更新时，需要运行配套 Forge 0.9.2。

使用“帮我审批”时，Forge 0.9.2 会用当前会话选中的模型及对应来源进行完整审核；审核请求可能消耗该来源的订阅额度或 API 费用。原生风险规则仍由桌面执行。

历史和当前模型显示来源名称与模型名称。来源停用、删除或目录不再包含当前模型时，网页保留当前选择并显示错误，由用户手动选择其他来源；不会自动改用其他 Key。来源专用加密压缩记录的切换限制由本机提示，错误后输入草稿保留。旧 API 6/7 返回普通模型目录时，沿用原来的模型菜单。

网页只接收脱敏来源标识、名称和模型信息，完整调用标识原样交给桌面。API 地址与 Key 在桌面管理，网页不提供密钥管理接口。详细能力与限制见 [多 API Key 模型来源](https://github.com/HOMEFTW/codex-forge/blob/main/docs/multi-api-sources.md)。

## 获取截屏

侧栏工具按“锁定网页 → 获取截屏 → 传输文件 → 主题 → 设置”排列。电脑端纵向排列，手机端底部分为连接状态/刷新行与五个等宽工具按钮行。插件统一从聊天右上角打开。每次点击仅截取本机当前主屏幕，在网页预览、放大或下载；重新截屏需再次点击。锁定、关闭预览或连接断开后清除当前图片，不自动重试或持续抓屏。

需要配套 API 7 宿主，以及网页聊天已审阅的 `desktop.capture` 权限和 `desktop-screenshot` v1 能力。截屏使用 JPEG（最长边 1920、图片不超过 512 KiB），尺寸与时间显示在预览下方。图片经现有加密连接传回，宿主和中转不将其保存为文件；“下载截屏”由浏览器保存。

## 右侧栏、网页插件与预测

聊天右上角提供“子代理”和“插件”入口。电脑端宽度按钮按“普通 → 加宽 → 占满会话列表右侧区域”三档循环，可随时收起；手机端使用全屏抽屉。子代理页分页读取当前会话的所有层级后代（含已归档），显示名称、角色、运行状态和最近内容，点击查看完整聊天；子代理会话顶部可返回主会话。左侧只显示主会话，子代理集中在右侧查看。查看子代理使用只读历史接口，避免恢复正在运行的 Guardian 审查任务；后台运行与停止无需点选即可更新。跨会话通信单独显示正文，并用“来源会话 → 本会话”和“本会话 → 目标会话”区分收、发消息。

每轮结束后，思考、工具调用、调试截图、会话之间发送和收到的消息及中间进度默认收进“处理过程”，点击可随时展开。运行中默认展开；用户直接输入的消息、最终回复及待确认审批保留直接展示。

API 7 将十个内置插件注册到网页，是否可用继续由桌面的启用、审阅和权限决定。右侧“插件”页可打开画布、待办、记忆、信息统计、协作及设置面板；开发者工具与网页聊天只提供状态摘要，不单独放置左侧插件图标。插件安装、授权、凭据、桌面路径打开及系统交互仍通过桌面处理，网页面板会提示具体限制。

第三方插件需显式声明 `web.register`、`web-plugins` v1 和 `contributes.web` 的面板、后台方法及事件。注册后可复用默认 SDK 的元数据、上下文、设置、存储与公共业务接口，每项按目标插件原有权限检查。面板使用独立隔离 iframe；切换聊天、停用插件、断线或锁定会释放访问句柄。完整清单和调用契约见 [Forge API 7 文档](https://github.com/HOMEFTW/codex-forge/blob/main/docs/API-7-WEB-PLUGINS.md) 与 [第三方面板示例](https://github.com/HOMEFTW/codex-forge/tree/main/examples/web-panel)；请使用同版本源码。

提示词预测复用本机“自动提示词预测”设置：空白输入框在新回合结束后显示建议，按 Tab 或手机点击填入可编辑草稿，仍需自行发送。输入、组词、Esc、添加附件、切换会话、隐藏或锁定页面会取消当前建议。桌面和多个网页共享同一回合采样，刷新历史不补采样；原生预测优先规则保持。

升级时需同时更新服务器的 `web`、`relay` 与桌面的完整 API 7 配套包。仅替换网页插件无法加载新的宿主接口，桌面需完整退出后重新启动并审阅新增权限；原配对和已完成的传输文件保留。旧 API 6 桌面仍可使用基础聊天和文件传输，新功能会显示升级提示。

## 部署教程

以下命令面向 **Ubuntu 22.04/24.04 或使用 systemd 的 Debian**，通过 SSH 在服务器运行。使用独立域名的根路径，例如 `https://chat.example.com`；当前模板使用标准 443 端口，不配置子路径。

域名部署是默认流程。若暂时没有域名，先阅读后面的“可选：公网 IPv4 HTTPS”，再执行共同的安装步骤。

### 1. 准备服务器和域名

准备：

- 可登录且具有 sudo 权限的 Linux 服务器。
- 将 `chat.example.com` 的 A 记录指向服务器公网 IPv4；如配置 AAAA，IPv6 也必须正确到达该服务器。
- 在云安全组和服务器防火墙中允许 TCP 80、443，保留自己的 SSH 管理通道。8787 只监听本机，无需对公网开放。
- 在中国大陆服务器使用域名时，先满足云服务商要求的备案及接入备案条件。

设定自己的域名和证书通知邮箱；后续命令沿用这两个变量：

```sh
FORGE_HOST='chat.example.com'
ACME_EMAIL='admin@example.com'
sudo apt-get update
sudo apt-get install -y git curl ca-certificates xz-utils tar nginx python3-venv
```

### 2. 安装 Node.js 22

构建和中转使用 Node.js 22。以下从 Node 官方站点下载对应架构的 22.x 包，并核对官方 SHA256 清单；运行时固定放在 `/opt/forge-web/runtime`，与 systemd 模板一致。

```sh
case "$(uname -m)" in
  x86_64) FORGE_ARCH=x64 ;;
  aarch64) FORGE_ARCH=arm64 ;;
  *) echo '本教程支持 Linux x64 / arm64'; exit 1 ;;
esac
NODE_STAGE="$(mktemp -d)"
(
  set -eu
  cd "$NODE_STAGE"
  curl -fLO https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt
  NODE_FILE="$(awk -v arch="$FORGE_ARCH" '$2 ~ ("^node-v22\\.[0-9]+\\.[0-9]+-linux-" arch "\\.tar\\.xz$") {print $2}' SHASUMS256.txt)"
  test -n "$NODE_FILE"
  curl -fLO "https://nodejs.org/dist/latest-v22.x/$NODE_FILE"
  awk -v file="$NODE_FILE" '$2 == file' SHASUMS256.txt | sha256sum -c -
  sudo install -d -m 755 /opt/forge-web/runtime
  sudo tar -xJf "$NODE_FILE" -C /opt/forge-web/runtime --strip-components=1 --no-same-owner
)
export PATH="/opt/forge-web/runtime/bin:$PATH"
node --version
npm --version
```

重新登录 SSH 后，需要再次执行上面的 `export PATH=...` 才能在命令行使用这份 Node。systemd 使用绝对路径，不依赖登录 shell。

### 3. 从干净克隆构建

```sh
git clone https://github.com/HOMEFTW/codex-forge-web.git
cd codex-forge-web
npm ci
npm run build
```

构建只需要本仓库及 npm 依赖。产物如下：

| 目录 | 用途 |
| --- | --- |
| `dist/web` | 网页和交互预览资源 |
| `dist/relay` | 已打包依赖的 Node 中转 |
| `dist/plugin` | Forge 内置插件交付文件，供宿主集成 |

云端仅安装 `web` 和 `relay`。桌面使用 Forge 安装包自带的“网页聊天”；更新云端不会自动更新桌面插件。

### 4. 生成独立凭据并安装服务

```sh
umask 077
node scripts/create-config.cjs "https://$FORGE_HOST"
sudo sh scripts/deploy-server.sh
sudo systemctl status forge-web --no-pager
curl --fail http://127.0.0.1:8787/healthz
```

生成器创建以下文件，并拒绝覆盖已有文件：

| 文件 | 内容及用途 |
| --- | --- |
| `output/deployment/relay.local.json` | 中转配置：公开地址、设备令牌、口令文件位置 |
| `output/deployment/password.local.json` | 初始网页登录口令的 scrypt 哈希与 salt |
| `output/deployment/connection.local.json` | 桌面配对地址和设备令牌 |
| `output/deployment/网页访问凭据.local.txt` | 供管理员保存的初始口令与设备令牌 |

网页登录口令和设备连接令牌分别由安全随机数生成，用途独立。生成器不在终端打印值；需要配对时，在自己的 SSH 会话中查看最后一个文件并保存到密码管理器。生成目录已被 Git 忽略；这些文件含敏感信息，勿放入网页目录或公开仓库。

安装脚本创建专用账号 `forge-web`，安装只读程序和配置，并将口令哈希首次写入 `/var/lib/forge-web/password.json`。systemd 的 `StateDirectory` 允许服务更新这个文件，因此网页改密可跨重启、更新保留。重复安装会停止并提示使用更新脚本，不重置凭据。

`/healthz` 返回 `{"ok":true}` 说明中转在运行；桌面是否在线还需配对后在网页确认。

### 5. 配置 nginx 的 HTTP 验证入口

在仓库根目录运行：

```sh
sed "s/chat\\.example\\.com/$FORGE_HOST/g" deploy/nginx-http.conf |
  sudo tee /etc/nginx/sites-available/forge-web >/dev/null
sudo ln -sfn /etc/nginx/sites-available/forge-web /etc/nginx/sites-enabled/forge-web
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx
```

证书验证目录为 `/var/lib/forge-web-acme`。这一步网页根路径返回 404 是预期行为，完成 HTTPS 后才开放聊天页面。模板只管理名为 `forge-web` 的站点；若服务器已有相同域名站点，先合并配置，避免重复的 `server_name`。

### 6. 签发域名证书并开启 HTTPS

先确认 DNS 和公网 80 端口可到达 nginx。下面命令使用 Let's Encrypt，并接受其服务条款；邮箱用于证书相关通知。

```sh
sudo apt-get install -y certbot
sudo certbot certonly --webroot -w /var/lib/forge-web-acme \
  --cert-name forge-web -d "$FORGE_HOST" \
  --email "$ACME_EMAIL" --agree-tos --non-interactive

sed "s/chat\\.example\\.com/$FORGE_HOST/g" deploy/nginx-https.conf |
  sudo tee /etc/nginx/sites-available/forge-web >/dev/null
sudo nginx -t
sudo systemctl reload nginx

sudo install -d /etc/letsencrypt/renewal-hooks/deploy
sudo install -m 755 deploy/nginx-renew-hook.sh \
  /etc/letsencrypt/renewal-hooks/deploy/forge-web-nginx.sh
sudo systemctl enable --now certbot.timer
sudo certbot renew --cert-name forge-web --dry-run --run-deploy-hooks
curl --fail "https://$FORGE_HOST/healthz"
```

nginx 转发 HTTPS 和 WebSocket 到 `127.0.0.1:8787`；模板已包含 Upgrade、长连接超时和关闭代理缓冲。续期成功后执行 nginx 配置检查与 reload。

若系统的 Certbot 以其他调度方式安装，按该安装方式设置续期任务，不重复配置同一证书的调度器。证书续期需要继续保留公网 80 端口和验证目录。

### 7. 连接本机 Forge

1. 从 [Forge Releases](https://github.com/HOMEFTW/codex-forge/releases) 安装配套的 Forge 0.9.5 / API 7 客户端。使用旧版时先保存任务，再按发行说明升级。
2. 在“插件管理”中找到“网页聊天”，审阅 `backend.node`、`remote.control` 等声明权限并启用。
3. 打开“网页聊天”面板，填写：
   - 网页地址：`https://chat.example.com`，与服务器 `origin` 完全一致。
   - 设备连接令牌：生成文件中的“设备连接令牌”。
4. 点击“保存并连接”，等待连接成功。
5. 用浏览器打开相同地址，输入独立的“访问口令”；显示“本机已连接”后，可以查看真实历史。

本机 Forge 需保持运行、登录及联网。网页权限沿用桌面配置；停止网页访问可停用插件，清除配对可点击“断开并清除配置”。这不会删除桌面聊天记录。

### 8. 修改网页登录口令

登录网页后，打开“设置 → 修改访问口令”，输入当前口令及两次新口令。新口令长度为 8–256 字符。

保存后，所有网页会话退出并要求使用新口令登录；设备令牌和桌面连接保持。新哈希写入服务器 `/var/lib/forge-web/password.json`。生成目录里的初始凭据文本不会随网页改密自动更新，请同步自己的密码管理器。

### 可选：公网 IPv4 HTTPS

需要可直接到达的**固定公网 IPv4**。示例 `203.0.113.10` 是文档占位符，替换为自己的真实 IP。此路径使用 Let's Encrypt 的 IP 短有效期证书和 **Certbot 5.10.0**，不是将 IP 传给旧版 Certbot 的 `-d` 参数。

从新服务器安装时：

1. 第 1 步设置 `FORGE_HOST='203.0.113.10'` 和自己的 `ACME_EMAIL`。
2. 执行第 2–5 步，生成器地址为 `https://$FORGE_HOST`；HTTP 模板中的 server_name 也会替换为该 IP。
3. 用以下命令**替代第 6 步的域名签发流程**：

```sh
sudo sh scripts/install-ip-certificate.sh "$FORGE_HOST" "$ACME_EMAIL"
sudo sh scripts/enable-ip-https.sh "$FORGE_HOST"
```

第一个脚本在 `/opt/forge-web/certbot` 安装固定版本，使用 `--ip-address` 和 `--required-profile shortlived` 请求 IP 证书。第二个脚本加载 HTTPS 模板，安装独立的 `forge-web-certbot.timer`，每六小时检查一次（随机延迟最多 30 分钟），并执行续期模拟和 HTTPS 检查。检查结果：

```sh
sudo systemctl list-timers forge-web-certbot.timer --no-pager
sudo journalctl -u forge-web-certbot.service -n 50 --no-pager
sudo /opt/forge-web/certbot/bin/certbot certificates
```

这类证书有效期约六天，自动续期必须保持正常；公开 80 端口仍用于验证。新部署无需再安装域名步骤的系统 Certbot。已有 Certbot 的服务器应为该证书安排唯一调度器，并确认它调用支持 IP 的版本。

从已上线域名切换到 IP 属于地址迁移：需同时修改 `relay.json` 的 `origin`、证书/nginx 和桌面配对地址，保留现有口令及令牌；请勿重新执行初次凭据生成、安装流程覆盖已有数据。CA 能力和命令说明参见 [Certbot 官方使用文档](https://eff-certbot.readthedocs.io/en/stable/using.html)。

## 数据、更新与备份

### 数据位置

| 路径 | 作用 | 更新时处理 |
| --- | --- | --- |
| `/opt/forge-web/app` | web 与 relay 程序 | 随构建更新 |
| `/opt/forge-web/runtime` | Node 22 运行时 | 独立维护 |
| `/opt/forge-web/config/relay.json` | 地址、设备令牌、状态文件路径 | 保留 |
| `/var/lib/forge-web/password.json` | 当前网页登录口令哈希 | 保留；权限 600，账号 forge-web |
| `/opt/forge-web/backups` | 更新备份 | 仅 root 可读，按需离线保存 |
| `/etc/letsencrypt` | 证书、私钥、续期配置 | 保留并限制访问 |
| `~/.codex/forge-web`（桌面用户） | 本机配对配置、接收的附件 | 位于桌面，不放到云端 |

中转没有聊天历史数据库；历史保存在本机 Codex。中转内存中的网页登录会话会在服务重启后失效。

### 更新网页和中转

在源码目录切换到准备部署的版本后构建。若跟随默认分支，可使用：

```sh
export PATH="/opt/forge-web/runtime/bin:$PATH"
git pull --ff-only
npm ci
npm run build
mkdir -p output
tar -czf output/forge-web-app.tar.gz -C dist web relay
sudo sh scripts/update-server.sh "$(pwd)/output/forge-web-app.tar.gz"
curl --fail "https://$FORGE_HOST/healthz"
```

更新脚本先解包并检查，再短暂停止中转，将旧程序、配置和当前口令哈希保存到专用备份目录，安装新程序并检查本机健康状态；健康检查失败时恢复旧程序。更新保留现有配置和口令，不需要重新生成或配对。中转重启后网页重新登录，桌面插件自动重连。

如果新版本要求更新 Forge 插件，按对应 Forge 发行说明升级桌面。不要直接用云端更新脚本覆盖桌面安装目录。

### 完整备份与手动恢复

以下在服务器上创建一次完整备份，含密钥和口令哈希，权限仅限 root：

```sh
FORGE_BACKUP="/root/forge-web-backup-$(date +%Y%m%d-%H%M%S).tar.gz"
sudo systemctl stop forge-web
sudo sh -c 'umask 077; tar -czf "$1" -C / \
  opt/forge-web/app opt/forge-web/config var/lib/forge-web \
  etc/nginx/sites-available/forge-web etc/systemd/system/forge-web.service \
  etc/letsencrypt' sh "$FORGE_BACKUP"
sudo systemctl start forge-web
```

另外保存自己的 Node 版本信息；IP 部署还需保留 `deploy/forge-web-certbot.*` 的定时器模板和 Certbot 版本信息。证书验证目录可以重新创建，云端备份也不包含桌面聊天。

仅回退程序时，将更新脚本打印的备份目录填入下面的占位符：

```sh
FORGE_PREVIOUS='/opt/forge-web/backups/web-update.REPLACE_ME'
sudo test -d "$FORGE_PREVIOUS/app/web"
sudo systemctl stop forge-web
sudo mv /opt/forge-web/app "$FORGE_PREVIOUS/app-before-rollback"
sudo cp -a "$FORGE_PREVIOUS/app" /opt/forge-web/app
sudo systemctl start forge-web
curl --fail http://127.0.0.1:8787/healthz
```

程序回退保留当前口令。需要恢复完整备份时，先检查归档内容，在相同路径布局下停止服务、还原所需配置/数据并核对权限，再执行 `systemctl daemon-reload`、`nginx -t`、启动中转和 reload nginx。恢复旧口令哈希后，登录口令也会回到该备份时的值。

## 常见检查

```sh
sudo systemctl status forge-web nginx --no-pager
sudo journalctl -u forge-web -n 100 --no-pager
sudo nginx -t
curl --fail http://127.0.0.1:8787/healthz
curl --fail "https://$FORGE_HOST/healthz"
```

| 现象 | 检查 |
| --- | --- |
| 网页可打开但本机离线 | Forge 是否运行、插件是否启用、设备令牌是否一致、桌面能否访问 HTTPS |
| “来源不匹配”或 WebSocket 拒绝 | 浏览器地址与 `relay.json.origin` 是否完全相同，nginx 是否保留 Upgrade 头 |
| nginx 502 | forge-web 服务、Node 绝对路径、127.0.0.1:8787 |
| 改密保存失败 | `passwordFile` 是否配置；文件及父目录是否归 forge-web 所有；service 是否含 StateDirectory |
| 登录尝试过多 | 等一分钟再试；当前限速按中转连接地址计数，nginx 后多个浏览器会共享该额度 |
| IP 证书过期 | `forge-web-certbot.timer`、续期日志、80 端口、Certbot 版本 |
| 改动后仍显示旧页面 | 刷新网页；静态资源使用 ETag 和重新验证缓存 |

只读检查已部署静态文件是否对应当前构建：

```sh
node scripts/verify-web-assets.cjs "https://$FORGE_HOST"
```

`scripts/verify-desktop.cjs THREAD_ID` 使用本地生成目录中的凭据读取指定真实聊天，需要已连接的桌面和真实会话 ID。它不发模型请求。此类运维脚本用于管理员自己的终端，勿把配置文件放到公开目录。

## 开发与验证

构建不需要 Forge 源码；完整宿主/插件测试需要两个仓库放在同一父目录：

```text
workspace/
  codex-forge/
  codex-forge-web/
```

```sh
git clone https://github.com/HOMEFTW/codex-forge.git
git clone https://github.com/HOMEFTW/codex-forge-web.git
cd codex-forge
npm ci
cd ../codex-forge-web
npm ci
npm run build
npm test
```

未设置 `FORGE_NATIVE_CODEX` 时，真实 app-server 测试会跳过。要运行它，在装有受支持 Codex 的机器上指定可执行文件；例如 Windows PowerShell：

```powershell
$env:FORGE_NATIVE_CODEX='C:\path\to\Codex\app\resources\codex.exe'
npm test
```

审批桥的隔离集成测试还可使用受支持版本的官方 `app-server-host.js`（从官方 ASAR 提取，夹具会核对 SHA）。未设置 `FORGE_NATIVE_HOST_MODULE` 时该用例跳过；需配套包含审批桥夹具的 Forge 源码：

```powershell
$env:FORGE_NATIVE_HOST_MODULE='C:\path\to\extracted\app-server-host.js'
node --test tests/approval-integration.test.cjs
```

原生测试使用隔离的数据目录和本地模型响应夹具，不调用付费模型。测试与本地模块预览仍需要兼容 API 7 的兄弟 Forge 源码。生产环境不要运行会创建测试设备连接的 `public-smoke.cjs`：中转当前只支持一台设备，它会替换已连接的桌面；优先使用上面的只读验收脚本。

本次发布已通过不含历史 output/凭据/dist 的干净源码构建及26项完整测试（含隔离原生链路）。部署模板已做配置生成/真实中转登录测试及 shell 语法检查，尚未在全新 Linux 主机完整执行。实际部署请以上面的 HTTPS、续期模拟和桌面在线检查作为验收。更多范围见 [验证说明](docs/VALIDATION.md)。

## 许可证

[MIT](LICENSE)。构建产物中的 `THIRD-PARTY-NOTICES.txt` 保留打包依赖的许可证。
