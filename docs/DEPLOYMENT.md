# Forge Web 部署与维护

[返回首页](../README.md) · [首次部署](#首次部署) · [公网 IPv4](#公网-ipv4-https) · [更新](#更新网页和中转) · [备份与恢复](#完整备份与手动恢复) · [排查](#常见检查)

## 首次部署

以下命令面向 **Ubuntu 22.04/24.04 或使用 systemd 的 Debian**，通过 SSH 在服务器运行。使用独立域名的根路径，例如 `https://chat.example.com`。当前模板使用标准 443 端口，不配置子路径。

域名部署是默认流程。若暂时没有域名，先阅读[公网 IPv4 HTTPS](#公网-ipv4-https)，再执行共同的安装步骤。

### 1. 准备服务器和域名

- 可登录且具有 sudo 权限的 Linux 服务器。
- 将 `chat.example.com` 的 A 记录指向服务器公网 IPv4。如配置 AAAA，IPv6 也必须正确到达该服务器。
- 在云安全组和服务器防火墙中允许 TCP 80、443，保留自己的 SSH 管理通道。8787 只监听本机，无需对公网开放。
- 在中国大陆服务器使用域名时，先满足云服务商要求的备案及接入备案条件。

设定自己的域名和证书通知邮箱。请在同一个 SSH 会话中继续执行后续命令。

```sh
FORGE_HOST='chat.example.com'
ACME_EMAIL='admin@example.com'
sudo apt-get update
sudo apt-get install -y git curl ca-certificates xz-utils tar nginx python3-venv
```

### 2. 安装 Node.js 22

构建和中转使用 Node.js 22。以下从 Node 官方站点下载对应架构的 22.x 包，并核对官方 SHA256 清单。运行时固定放在 `/opt/forge-web/runtime`，与 systemd 模板一致。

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

### 3. 准备程序文件

以下命令从 GitHub 构建已发布的 Web 0.10.13。已有 [发行 ZIP](https://github.com/HOMEFTW/codex-forge-web/releases/download/v0.10.13/Codex-Forge-Web-0.10.13.zip) 时，解压后进入包含 `package.json` 的目录，执行 `npm ci`。如果已有 `dist/web` 和 `dist/relay` 就可以直接执行第 4 步。

```sh
git clone --branch v0.10.13 https://github.com/HOMEFTW/codex-forge-web.git
cd codex-forge-web
npm ci
npm run build
```

构建只需要本仓库及 npm 依赖。

| 目录 | 用途 |
| --- | --- |
| `dist/web` | 网页和交互预览资源 |
| `dist/relay` | 已打包依赖的 Node 中转 |
| `dist/plugin` | Forge 内置插件交付文件，供宿主集成 |

云端仅安装 `web` 和 `relay`。桌面使用 Forge 安装包自带的“网页聊天”。更新云端不会自动更新桌面插件。

### 4. 生成独立凭据并安装服务

```sh
umask 077
node scripts/create-config.cjs "https://$FORGE_HOST"
sudo sh scripts/deploy-server.sh
sudo systemctl status forge-web --no-pager
curl --fail http://127.0.0.1:8787/healthz
```

生成器会创建以下四个文件。已有配置会保留，生成器会提示停止。

| 文件 | 内容及用途 |
| --- | --- |
| `output/deployment/relay.local.json` | 中转的公开地址、设备令牌和口令文件位置 |
| `output/deployment/password.local.json` | 初始网页登录口令的 scrypt 哈希与 salt |
| `output/deployment/connection.local.json` | 桌面配对地址和设备令牌 |
| `output/deployment/网页访问凭据.local.txt` | 供管理员保存的初始口令与设备令牌 |

网页登录口令和设备连接令牌分别由安全随机数生成，用途独立。生成器不在终端打印值。需要配对时，在自己的 SSH 会话中查看最后一个文件并保存到密码管理器。生成目录已被 Git 忽略。这些文件含敏感信息，勿放入网页目录或公开仓库。

安装脚本创建专用账号 `forge-web`，安装只读程序和配置，并将口令哈希首次写入 `/var/lib/forge-web/password.json`。systemd 的 `StateDirectory` 允许服务更新这个文件，因此网页改密可跨重启、更新保留。重复安装会停止并提示使用更新脚本，不重置凭据。

`/healthz` 返回 `{"ok":true}` 说明中转在运行。桌面是否在线还需配对后在网页确认。

### 5. 配置 nginx 的 HTTP 验证入口

在仓库根目录执行以下命令，先让 nginx 提供证书验证入口。

```sh
sed "s/chat\\.example\\.com/$FORGE_HOST/g" deploy/nginx-http.conf |
  sudo tee /etc/nginx/sites-available/forge-web >/dev/null
sudo ln -sfn /etc/nginx/sites-available/forge-web /etc/nginx/sites-enabled/forge-web
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx
```

证书验证目录为 `/var/lib/forge-web-acme`。这一步网页根路径返回 404 是预期行为，完成 HTTPS 后才开放聊天页面。模板只管理名为 `forge-web` 的站点。若服务器已有相同域名站点，先合并配置，避免重复的 `server_name`。

### 6. 签发域名证书并开启 HTTPS

先确认 DNS 和公网 80 端口可到达 nginx。下面命令使用 Let's Encrypt，并接受其服务条款。邮箱用于证书相关通知。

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

nginx 转发 HTTPS 和 WebSocket 到 `127.0.0.1:8787`。模板已包含 Upgrade、长连接超时和关闭代理缓冲。续期成功后执行 nginx 配置检查与 reload。

若系统的 Certbot 以其他调度方式安装，按该安装方式设置续期任务，不重复配置同一证书的调度器。证书续期需要继续保留公网 80 端口和验证目录。

### 7. 连接本机 Forge

1. 从 [Forge Releases](https://github.com/HOMEFTW/codex-forge/releases) 安装 Forge 0.10.13 或更新的兼容 API 8 客户端。使用旧版时先保存任务，再按发行说明升级。
2. 在“插件管理”中找到“网页聊天”，审阅 `backend.node`、`remote.control` 等声明权限并启用。
3. 打开“网页聊天”面板，填入以下两项。
   - 网页地址使用自己的 HTTPS 根地址，须与服务器 `origin` 完全一致。
   - 设备连接令牌取自首次部署生成的凭据文件。
4. 点击“保存并连接”，等待连接成功。
5. 用浏览器打开相同地址，输入独立的“访问口令”。显示“本机已连接”后，可以查看真实历史。

本机 Forge 需保持运行、登录及联网。网页权限沿用桌面配置。停止网页访问可停用插件，清除配对可点击“断开并清除配置”。这不会删除桌面聊天记录。

### 8. 修改网页登录口令

登录网页后，打开“设置 → 修改访问口令”，输入当前口令及两次新口令。新口令长度为 8–256 字符。

保存后，所有网页会话退出并要求使用新口令登录。设备令牌和桌面连接保持。新哈希写入服务器 `/var/lib/forge-web/password.json`。生成目录里的初始凭据文本不会随网页改密自动更新，请同步自己的密码管理器。

### 公网 IPv4 HTTPS

需要可直接到达的**固定公网 IPv4**。示例 `203.0.113.10` 是文档占位符，替换为自己的真实 IP。此路径使用 Let's Encrypt 的 IP 短有效期证书和 **Certbot 5.10.0**，必须使用支持 `--ip-address` 的版本。

在新服务器上按以下顺序操作。

1. 第 1 步设置 `FORGE_HOST='203.0.113.10'` 和自己的 `ACME_EMAIL`。
2. 执行第 2–5 步，生成器地址为 `https://$FORGE_HOST`。HTTP 模板中的 server_name 也会替换为该 IP。
3. 用以下命令**替代第 6 步的域名签发流程**。

```sh
sudo sh scripts/install-ip-certificate.sh "$FORGE_HOST" "$ACME_EMAIL"
sudo sh scripts/enable-ip-https.sh "$FORGE_HOST"
```

第一个脚本在 `/opt/forge-web/certbot` 安装固定版本，使用 `--ip-address` 和 `--required-profile shortlived` 请求 IP 证书。第二个脚本加载 HTTPS 模板，安装独立的 `forge-web-certbot.timer`，每六小时检查一次（随机延迟最多 30 分钟），并执行续期模拟和 HTTPS 检查。用下面的命令检查续期计划和证书状态。

```sh
sudo systemctl list-timers forge-web-certbot.timer --no-pager
sudo journalctl -u forge-web-certbot.service -n 50 --no-pager
sudo /opt/forge-web/certbot/bin/certbot certificates
```

这类证书有效期约六天，自动续期必须保持正常。公开 80 端口仍用于验证。新部署无需再安装域名步骤的系统 Certbot。已有 Certbot 的服务器应为该证书安排唯一调度器，并确认它调用支持 IP 的版本。

从已上线域名切换到 IP 时，请同时修改 `relay.json` 的 `origin`、证书/nginx 和桌面配对地址，保留现有口令及令牌。请勿重新执行初次凭据生成、安装流程覆盖已有数据。CA 能力和命令说明参见 [Certbot 官方使用文档](https://eff-certbot.readthedocs.io/en/stable/using.html)。

## 数据、更新与备份

### 数据位置

| 路径 | 作用 | 更新时处理 |
| --- | --- | --- |
| `/opt/forge-web/app` | web 与 relay 程序 | 随构建更新 |
| `/opt/forge-web/runtime` | Node 22 运行时 | 独立维护 |
| `/opt/forge-web/config/relay.json` | 地址、设备令牌、状态文件路径 | 保留 |
| `/var/lib/forge-web/password.json` | 当前网页登录口令哈希 | 保留。权限 600，账号 forge-web |
| `/opt/forge-web/backups` | 更新备份 | 仅 root 可读，按需离线保存 |
| `/etc/letsencrypt` | 证书、私钥、续期配置 | 保留并限制访问 |
| `~/.codex/forge-web`（桌面用户） | 本机配对配置、接收的附件 | 位于桌面，不放到云端 |

中转没有聊天历史数据库。历史保存在本机 Codex。中转内存中的网页登录会话会在服务重启后失效。

### 更新网页和中转

先设好 `FORGE_HOST`，在源码目录切换到目标版本。首次按标签克隆的仓库可执行 `git fetch --tags` 后用 `git switch --detach v0.10.13` 切换，按需替换标签。如果使用 `main` 分支，可先运行 `git pull --ff-only`。

```sh
export PATH="/opt/forge-web/runtime/bin:$PATH"
npm ci
npm run build
mkdir -p output
tar -czf output/forge-web-app.tar.gz -C dist web relay
sudo sh scripts/update-server.sh "$(pwd)/output/forge-web-app.tar.gz"
curl --fail "https://$FORGE_HOST/healthz"
```

更新脚本先解包并检查，再短暂停止中转，将旧程序、配置和当前口令哈希保存到专用备份目录，安装新程序并检查本机健康状态。健康检查失败时恢复旧程序。更新保留现有配置和口令，不需要重新生成或配对。中转重启后网页重新登录，桌面插件自动重连。

如果新版本要求更新 Forge 插件，按对应 Forge 发行说明升级桌面。不要直接用云端更新脚本覆盖桌面安装目录。

### 完整备份与手动恢复

以下在服务器上创建一次完整备份，含密钥和口令哈希，权限仅限 root。

```sh
FORGE_BACKUP="/root/forge-web-backup-$(date +%Y%m%d-%H%M%S).tar.gz"
sudo systemctl stop forge-web
sudo sh -c 'umask 077; tar -czf "$1" -C / \
  opt/forge-web/app opt/forge-web/config var/lib/forge-web \
  etc/nginx/sites-available/forge-web etc/systemd/system/forge-web.service \
  etc/letsencrypt' sh "$FORGE_BACKUP"
sudo systemctl start forge-web
```

另外保存自己的 Node 版本信息。IP 部署还需保留 `deploy/forge-web-certbot.*` 的定时器模板和 Certbot 版本信息。证书验证目录可以重新创建，云端备份也不包含桌面聊天。

仅回退程序时，将更新脚本打印的备份目录填入下面的占位符。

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
| 改密保存失败 | `passwordFile` 是否配置。文件及父目录是否归 forge-web 所有。service 是否含 StateDirectory |
| 登录尝试过多 | 等一分钟再试。当前限速按中转连接地址计数，nginx 后多个浏览器会共享该额度 |
| IP 证书过期 | `forge-web-certbot.timer`、续期日志、80 端口、Certbot 版本 |
| 改动后仍显示旧页面 | 刷新网页。静态资源使用 ETag 和重新验证缓存 |

在构建目录中执行以下只读检查，核对线上资源是否与本地构建一致。

```sh
node scripts/verify-web-assets.cjs "https://$FORGE_HOST"
```

`scripts/verify-desktop.cjs THREAD_ID` 使用本地生成目录中的凭据读取指定真实聊天，需要已连接的桌面和真实会话 ID。它不发模型请求。此类运维脚本用于管理员自己的终端，勿把配置文件放到公开目录。
