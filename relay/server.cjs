'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { WebSocketServer, WebSocket } = require('ws');

const digest = value => crypto.createHash('sha256').update(String(value)).digest();
const equal = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));
const json = (res, status, value, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(value));
};
async function body(req, max = 8192) {
  const chunks = []; let bytes = 0;
  for await (const chunk of req) { bytes += chunk.length; if (bytes > max) throw Error('请求过大'); chunks.push(chunk); }
  return JSON.parse(Buffer.concat(chunks).toString());
}
function createRelay(config) {
  const origin = new URL(config.origin).origin;
  const secure = origin.startsWith('https:');
  if (!secure && !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname)) throw Error('公网服务必须使用 HTTPS');
  let credentials = config.passwordFile ? JSON.parse(fs.readFileSync(config.passwordFile, 'utf8')) : config;
  if (!config.deviceToken || config.deviceToken.length < 32 || !/^[a-f0-9]{64}$/.test(credentials.passwordHash || '') || !/^[a-f0-9]{32}$/.test(credentials.passwordSalt || '')) throw Error('缺少登录和设备凭据');
  const serverToken = config.serverDeviceToken;
  if (serverToken !== undefined && (typeof serverToken !== 'string' || serverToken.length < 32 || equal(serverToken, config.deviceToken))) throw Error('服务器运行端需要独立的设备凭据');
  const sessions = new Map(), browsers = new Map(), pending = new Map(), attempts = new Map();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });
  const devices = new Map();
  let stopped = false;
  const send = (ws, value) => { if (ws?.readyState === WebSocket.OPEN) { if (ws.bufferedAmount > 8 * 1024 * 1024) ws.close(1013, '接收过慢'); else ws.send(JSON.stringify(value)); } };
  const online = runtime => devices.get(runtime)?.readyState === WebSocket.OPEN;
  const runtimeName = runtime => runtime === 'server' ? '服务器 Codex CLI' : '本机 Codex';
  const sendStatus = ws => send(ws, { type:'status', online:online(ws.runtime), ...(serverToken && {
    runtime:ws.runtime, runtimes:{ desktop:online('desktop'), server:online('server') }
  }) });
  const publishStatus = () => { for (const ws of browsers.values()) sendStatus(ws); };
  function clearPending(runtime, error) {
    for (const [id, entry] of pending) {
      if (entry.runtime !== runtime) continue;
      clearTimeout(entry.timer); pending.delete(id);
      send(entry.ws, { type:'reply', id:entry.clientId, error });
    }
  }
  const getSession = req => {
    const token = /(?:^|;\s*)forge_web_session=([^;]+)/.exec(req.headers.cookie || '')?.[1];
    const session = token && sessions.get(token);
    if (!session || session.expires < Date.now()) { if (token) sessions.delete(token); return null; }
    return { token, ...session };
  };
  const cookie = (value, age) => `forge_web_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}`;
  const allowAttempt = req => {
    const ip = req.socket.remoteAddress, now = Date.now();
    const attempt = attempts.get(ip) || { count: 0, until: now + 60000 };
    if (attempt.until <= now) { attempt.count = 0; attempt.until = now + 60000; }
    attempts.set(ip, attempt); return ++attempt.count <= 8;
  };
  const verifyPassword = async (password, record) => {
    const hash = await new Promise((resolve, reject) => crypto.scrypt(password, record.passwordSalt, 32, (error, value) => error ? reject(error) : resolve(value.toString('hex'))));
    return record === credentials && equal(hash, record.passwordHash);
  };
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src 'self'; font-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    try {
      const url = new URL(req.url, origin);
      if (url.pathname === '/healthz') return json(res, 200, { ok: true });
      if (url.pathname === '/api/session' && req.method === 'GET') return json(res, 200, { authenticated: !!getSession(req) });
      if (url.pathname.startsWith('/api/') && req.headers.origin !== origin) return json(res, 403, { error: '来源不匹配' });
      if (url.pathname === '/api/login' && req.method === 'POST') {
        if (!allowAttempt(req)) return json(res, 429, { error: '尝试过多，请一分钟后再试' });
        const input = await body(req);
        const record = credentials;
        if (typeof input.password !== 'string' || input.password.length > 256 || !await verifyPassword(input.password, record) || record !== credentials) return json(res, 401, { error: '访问口令不正确' });
        if (sessions.size >= 64) sessions.delete(sessions.keys().next().value);
        const token = crypto.randomBytes(32).toString('base64url');
        sessions.set(token, { expires: Date.now() + 12 * 60 * 60 * 1000 }); attempts.delete(req.socket.remoteAddress);
        return json(res, 200, { authenticated: true }, { 'Set-Cookie': cookie(token, 43200) });
      }
      if (url.pathname === '/api/password' && req.method === 'POST') {
        if (!getSession(req)) return json(res, 401, { error: '请先登录' });
        if (!config.passwordFile) return json(res, 503, { error: '服务器尚未启用口令修改' });
        const input = await body(req);
        if (typeof input.currentPassword !== 'string' || input.currentPassword.length > 256 || typeof input.newPassword !== 'string' || input.newPassword.length < 8 || input.newPassword.length > 256 || !input.newPassword.trim()) return json(res, 400, { error: '请填写当前口令，新口令长度为 8–256 个字符' });
        if (!allowAttempt(req)) return json(res, 429, { error: '尝试过多，请一分钟后再试' });
        if (!await verifyPassword(input.currentPassword, credentials) || !getSession(req)) return json(res, 401, { error: '当前口令不正确或登录已失效' });
        const next = passwordRecord(input.newPassword), temporary = config.passwordFile + '.' + crypto.randomUUID() + '.tmp';
        try {
          fs.writeFileSync(temporary, JSON.stringify(next) + '\n', { mode: 0o600, flag: 'wx' });
          fs.renameSync(temporary, config.passwordFile);
        } catch {
          try { fs.unlinkSync(temporary); } catch {}
          return json(res, 500, { error: '口令保存失败，原口令仍然有效，请稍后重试' });
        }
        credentials = next; sessions.clear(); attempts.clear();
        json(res, 200, { changed: true }, { 'Set-Cookie': cookie('', 0) });
        for (const ws of browsers.values()) ws.close(1000, '访问口令已修改，请重新登录');
        return;
      }
      if (url.pathname === '/api/logout' && req.method === 'POST') {
        const session = getSession(req);
        if (session) { sessions.delete(session.token); for (const ws of browsers.values()) if (ws.session === session.token) ws.close(1000, '已退出'); }
        return json(res, 200, { authenticated: false }, { 'Set-Cookie': cookie('', 0) });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: '方法不支持' });
      const assets = { '/': 'index.html', '/index.html': 'index.html', '/app.js': 'app.js', '/app.css': 'app.css', '/favicon.svg': 'favicon.svg', '/THIRD-PARTY-NOTICES.txt':'THIRD-PARTY-NOTICES.txt', '/render.html':'render.html', '/render.js':'render.js', '/render.css':'render.css', '/mermaid.js':'mermaid.js', '/plugin-frame.html':'plugin-frame.html','/plugin-frame.js':'plugin-frame.js' };
      const name = assets[url.pathname];
      if (!name) return json(res, 404, { error: '未找到' });
      if(name==='render.html'){
        res.removeHeader('X-Frame-Options');
        res.setHeader('Content-Security-Policy', "sandbox allow-scripts; default-src 'none'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://esm.sh https://cdn.jsdelivr.net https://unpkg.com https://persistent.oaistatic.com/plugins/visualize/; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://fonts.bunny.net; img-src data: blob: https:; media-src data: blob:; font-src https://fonts.gstatic.com https://fonts.bunny.net; connect-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'");
      }
      if(name==='plugin-frame.html'){
        res.removeHeader('X-Frame-Options');
        res.setHeader('Content-Security-Policy', "sandbox allow-scripts allow-forms allow-modals; default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'");
      }
      const file = path.join(config.webRoot || path.join(__dirname, '../web'), name);
      const data = fs.readFileSync(file), type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.txt':'text/plain; charset=utf-8' }[path.extname(file)];
      const etag='"'+crypto.createHash('sha256').update(data).digest('hex')+'"';
      res.setHeader('ETag',etag);res.setHeader('Cache-Control','no-cache');
      if(req.headers['if-none-match']===etag){res.writeHead(304);res.end();return;}
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length }); res.end(req.method === 'HEAD' ? undefined : data);
    } catch { json(res, 400, { error: '请求格式错误' }); }
  });
  server.on('upgrade', (req, socket, head) => {
    const reject = status => { socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`); };
    const url = new URL(req.url, origin);
    if (url.pathname === '/ws/device') {
      if (req.headers.origin) return reject('401 Unauthorized');
      const auth = req.headers.authorization || '';
      const local = ['127.0.0.1', '::ffff:127.0.0.1', '::1'].includes(req.socket.remoteAddress) && !req.headers['x-forwarded-proto'];
      const runtime = equal(auth, `Bearer ${config.deviceToken}`) ? 'desktop'
        : serverToken && local && equal(auth, `Bearer ${serverToken}`) ? 'server' : null;
      if (!runtime) return reject('401 Unauthorized');
      wss.handleUpgrade(req, socket, head, ws => {
        devices.get(runtime)?.close(1012, '设备重新连接');
        clearPending(runtime, { code:'DEVICE_RECONNECTED', message:runtimeName(runtime)+'已重新连接，请核对聊天状态后操作' });
        devices.set(runtime, ws); ws.alive = true; ws.on('pong', () => { ws.alive = true; });
        ws.on('message', bytes => {
          if (devices.get(runtime) !== ws) return;
          let msg; try { msg = JSON.parse(bytes.toString()); } catch { ws.close(1007); return; }
          if (msg.type === 'reply') {
            const entry = pending.get(msg.id); if (entry?.runtime !== runtime) return;
            clearTimeout(entry.timer); pending.delete(msg.id); send(entry.ws, { ...msg, id: entry.clientId });
          } else if (msg.type === 'event' || msg.type === 'reset') {
            if (msg.clientId) {
              const browser = browsers.get(msg.clientId);
              if (browser?.runtime === runtime) send(browser, msg);
            } else for (const browser of browsers.values()) if (browser.runtime === runtime) send(browser, msg);
          }
        });
        ws.on('close', () => {
          if (devices.get(runtime) !== ws) return; devices.delete(runtime);
          clearPending(runtime, { code:'DEVICE_OFFLINE', message:runtimeName(runtime)+'连接已断开；消息可能已送达，请重连后查看记录' });
          publishStatus();
        });
        ws.on('error', () => {}); send(ws, { type: 'ready' }); publishStatus();
      });
    } else if (url.pathname === '/ws/browser') {
      const session = getSession(req);
      if (!session || req.headers.origin !== origin) return reject('401 Unauthorized');
      const runtime = url.searchParams.get('runtime') ?? 'desktop';
      if (runtime !== 'desktop' && !(runtime === 'server' && serverToken)) return reject('400 Bad Request');
      if (browsers.size >= 12) return reject('429 Too Many Requests');
      wss.handleUpgrade(req, socket, head, ws => {
        const client = crypto.randomUUID(); browsers.set(client, ws); ws.session = session.token; ws.runtime = runtime; ws.alive = true;
        ws.on('pong', () => { ws.alive = true; });
        sendStatus(ws);
        ws.on('message', bytes => {
          let msg; try { msg = JSON.parse(bytes.toString()); } catch { ws.close(1007); return; }
          if (!sessions.has(ws.session) || session.expires < Date.now()) return ws.close(1008, '请重新登录');
          if (msg.type !== 'call' || typeof msg.id !== 'string' || msg.id.length > 100 || typeof msg.method !== 'string') return ws.close(1008, '无效请求');
          const device = devices.get(runtime);
          if (!online(runtime)) return send(ws, { type: 'reply', id: msg.id, error: { code: 'DEVICE_OFFLINE', message: runtimeName(runtime)+'未连接' } });
          if (pending.size >= 128) return send(ws, { type: 'reply', id: msg.id, error: { code: 'BUSY', message: '请求过多' } });
          const id = crypto.randomUUID();
          const timer = setTimeout(() => { pending.delete(id); send(ws, { type: 'reply', id: msg.id, error: { code: 'TIMEOUT', message: '请求超时，请核对聊天记录后重试' } }); }, msg.method==='prediction'&&msg.params?.action==='ready'?140000:90000);
          pending.set(id, { ws, clientId: msg.id, timer, runtime });
          send(device, { type: 'call', id, method: msg.method, params: msg.params || {}, clientId:client, requestId:client+':'+msg.id });
        });
        ws.on('close', () => { browsers.delete(client); send(devices.get(runtime),{type:'browser/closed',clientId:client}); for (const [id, entry] of pending) if (entry.ws === ws) { clearTimeout(entry.timer); pending.delete(id); } });
        ws.on('error', () => {});
      });
    } else reject('404 Not Found');
  });
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } }
    for (const [key, value] of sessions) if (value.expires < Date.now()) sessions.delete(key);
    for (const [key, value] of attempts) if (value.until < Date.now()) attempts.delete(key);
  }, 25000); heartbeat.unref();
  return { server, async close() { if (stopped) return; stopped = true; clearInterval(heartbeat); for (const entry of pending.values()) clearTimeout(entry.timer); for (const ws of wss.clients) ws.terminate(); wss.close(); await new Promise(resolve => server.close(resolve)); }, status: () => ({ online: online('desktop'), browsers: browsers.size }) };
}
function passwordRecord(password) { const passwordSalt = crypto.randomBytes(16).toString('hex'); return { passwordSalt, passwordHash: crypto.scryptSync(password, passwordSalt, 32).toString('hex') }; }
module.exports = { createRelay, passwordRecord };
if (require.main === module) {
  const file = process.env.FORGE_WEB_CONFIG || path.join(__dirname, '../relay.local.json');
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  const relay = createRelay(config);
  relay.server.listen(config.port || 8787, config.host || '127.0.0.1', () => console.log('Forge Web relay ready'));
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, async () => { await relay.close(); process.exit(0); });
}
