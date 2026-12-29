'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const { AsyncResource } = require('node:async_hooks');
const { WebSocket } = require('ws');
const {readAttachment}=require('./attachments.cjs');
const {toolImages,prefix:toolImagePrefix}=require('./tool-images.cjs');
const {createTransfers,capability}=require('./transfers.cjs');
const {createLocalFiles,localCapability}=require('./local-files.cjs');
const CALLS = new Set(['model/list','project/list','project/create','project/delete','thread/metadata/update','thread/list','thread/read','thread/turns/list','thread/items/list','thread/items/read','thread/start','thread/readState/update','thread/settings/update','thread/resume','thread/fork','thread/compact/start','thread/goal/set','review/start','skills/list','mcpServerStatus/list','account/rateLimits/read','thread/name/set','thread/archive','thread/unarchive','turn/start','turn/steer','turn/interrupt']);
const errorValue = error => ({ code: String(error?.code || 'REQUEST_FAILED'), message: String(error?.message || error).slice(0, 1500) });
const definiteApprovalError = new Set(['INVALID_ARGUMENT','PERMISSION_DENIED','STALE_REQUEST','APPROVAL_SNAPSHOT_UNAVAILABLE','METHOD_NOT_FOUND','CAPABILITY_UNAVAILABLE']);
const unknownApproval = () => ({error:{code:'APPROVAL_OUTCOME_UNKNOWN',message:'审批结果待确认，请在桌面端核对',uncertain:true}});
function createConnector(forge, options = {}) {
  const images=toolImages(forge);
  const connectionFile = options.connectionFile || path.join(os.homedir(), '.codex', 'forge-web', 'connection.json');
  const transfers=createTransfers(path.join(path.dirname(connectionFile),'transfers'));
  let localFilesAvailable=false;
  const files=createLocalFiles({trash:(path,version)=>forge.request('remoteChat.trash',{path,version})});
  // Unassigned legacy threads are grouped by cwd. Remember explicit removals
  // on the paired device so every browser sees the same project list.
  const detachedFile = path.join(path.dirname(connectionFile),'project-detached.json');
  let detached;
  function removals() {
    if (!detached) detached = new Set(fs.existsSync(detachedFile) ? JSON.parse(fs.readFileSync(detachedFile,'utf8')) : []);
    return detached;
  }
  function membership(thread) {
    return thread && !thread.projectId && removals().has(thread.id) ? {...thread,projectDetached:true} : thread;
  }
  let config, socket, retry, stopped = false, connecting = false, cursor = 0, epoch = null, failure = null, controller;
  // The relay sends a ping every 25s. A half-open TCP socket can stay OPEN
  // indefinitely after the relay has already dropped this device.
  const heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? 75000;
  const log = (level, message) => forge.log?.(level, message);
  // Only record fixed diagnostics and codes, never peer-supplied reasons or URLs.
  const codeOf = error => /^[A-Z][A-Z0-9_]{1,63}$/.test(error?.code) ? error.code : 'UNKNOWN';
  const completed = new Map(), predictionViews = new Set(), pluginClients = new Set(); let attempts = 0;
  let approvalAttempts = new Map();
  function setEpoch(next) {
    if (epoch !== next) {
      completed.clear();
      approvalAttempts = new Map();
    }
    epoch = next;
  }
  function respond(params, signature) {
    const id = params?.requestId;
    if (typeof id !== 'string' || !id || id.length > 200) {
      return Promise.resolve({error:{code:'INVALID_ARGUMENT',message:'审批请求 ID 无效'}});
    }
    const attemptsById = approvalAttempts;
    const previous = attemptsById.get(id);
    if (previous) return previous.signature === signature ? previous.promise : Promise.resolve(unknownApproval());
    const promise = dispatch('respond', params).then(
      result => attemptsById === approvalAttempts && result?.accepted === true ? {result} : unknownApproval(),
      cause => {
        if (attemptsById !== approvalAttempts) return unknownApproval();
        const error = errorValue(cause);
        if (definiteApprovalError.has(error.code)) attemptsById.delete(id);
        else error.uncertain = true;
        return {error};
      }
    );
    attemptsById.set(id, {signature, promise});
    return promise;
  }
  const status = () => ({ connected: socket?.readyState === WebSocket.OPEN, configured: !!config?.url, url: config?.url || '', error: failure, apiVersion: 7 });
  const send = value => { if (socket?.readyState === WebSocket.OPEN) { if (socket.bufferedAmount > 8 * 1024 * 1024) socket.close(1013); else socket.send(JSON.stringify(value)); } };
  const validate = value => {
    const url = new URL(value.url);
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw Error('请填写网页根地址，例如 https://chat.example.com');
    if (url.protocol !== 'https:' && !(options.allowLocal && url.protocol === 'http:' && ['127.0.0.1','localhost'].includes(url.hostname))) throw Error('网页地址必须使用 HTTPS');
    if (typeof value.token !== 'string' || value.token.length < 32 || value.token.length > 256) throw Error('设备连接令牌无效');
    return { url: url.origin, token: value.token };
  };
  async function closePrediction(clientId) {
    if (!predictionViews.delete(clientId)) return;
    await forge.request('remoteChat.prediction',{action:'close',clientId}).catch(()=>{});
  }
  const closePredictions=()=>Promise.all([...predictionViews].map(closePrediction));
  async function closePlugins(clientId) {
    if(!pluginClients.delete(clientId))return;
    await forge.request('remoteChat.plugins',{action:'close',clientId}).catch(()=>{});
  }
  const closePluginClients=()=>Promise.all([...pluginClients].map(closePlugins));
  async function dispatch(method, params, clientId) {
    if (method === 'bootstrap') {
      const boot=await forge.request('remoteChat.bootstrap', {});
      if(boot.promptPrediction&&!clientId)boot.promptPrediction={...boot.promptPrediction,state:'unavailable',reason:'请更新网页中转服务以使用提示词预测'};
      if(boot.webPlugins&&!clientId)boot.webPlugins={version:1,state:'unavailable',reason:'请更新网页中转服务以使用插件'};
      return {...boot,fileTransfer:capability,...(clientId&&boot.localTrash?{localFiles:localCapability}:{})};
    }
    if (method === 'editMessage') return forge.request('remoteChat.editMessage',params);
    if (method === 'regenerateTitle') return forge.request('remoteChat.regenerateTitle',{threadId:params.threadId});
    if (method === 'prediction') {
      if(typeof clientId!=='string'||!/^[a-f0-9-]{36}$/.test(clientId))throw Error('请更新网页中转服务以使用提示词预测');
      if(params?.action==='close'){await closePrediction(clientId);return {closed:true};}
      predictionViews.add(clientId);
      return forge.request('remoteChat.prediction',{...params,clientId});
    }
    if(method==='plugins'){
      if(typeof clientId!=='string'||!/^[a-f0-9-]{36}$/.test(clientId))throw Error('请更新网页中转服务以使用插件');
      pluginClients.add(clientId);
      return forge.request('remoteChat.plugins',{...params,clientId});
    }
    if (/^transfer\/(create|write|finish|cancel|list|read)$/.test(method)) return transfers[method.slice(9)](params||{});
    if (localFilesAvailable&&/^files\/(list|mkdir|create|write|finish|cancel|read|rename|move|trash|permanent)$/.test(method)) return files.request(method.slice(6),params||{},clientId);
    if (method === 'pending') return forge.request('remoteChat.pending', {});
    if (method === 'screenshot') return forge.request('remoteChat.screenshot', params);
    if (method === 'respond') return forge.request('remoteChat.respond', params);
    if (method === 'attachment/read') return typeof params.reference==='string'&&params.reference.startsWith(toolImagePrefix)?images.read(params):readAttachment(forge,params);
    if (!CALLS.has(method)) throw Object.assign(Error('不支持的聊天操作'), { code: 'METHOD_NOT_FOUND' });
    if (['turn/start','turn/steer'].includes(method) && Array.isArray(params.input)) {
      params = {...params, input:params.input.map(item => {
        if (item.type !== 'image') return item;
        const match = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(item.url || '');
        if (!match) throw Error('图片格式不支持，请使用 PNG、JPEG、WebP 或 GIF');
        const bytes = Buffer.from(match[2], 'base64');
        if (bytes.length > 600000) throw Error('单张图片超过 600 KB');
        const folder = path.join(path.dirname(connectionFile), 'attachments');
        fs.mkdirSync(folder, {recursive:true,mode:0o700});
        const file = path.join(folder, crypto.randomUUID()+'.'+match[1]);
        fs.writeFileSync(file,bytes,{mode:0o600});
        return {type:'localImage',path:file};
      })};
    }
    const result = await forge.request('remoteChat.request', { method, params });
    if (method === 'thread/items/list'||method === 'thread/items/read') return images.decorate(params.threadId,result);
    if (method === 'thread/metadata/update') {
      const {threadId,projectId} = params;
      if (result?.thread?.id !== threadId || (result.thread.projectId ?? '') !== projectId) throw Error('项目归属未确认，请刷新聊天列表');
      const ids = new Set(removals());
      if (projectId) ids.delete(threadId);
      else ids.add(threadId);
      const temp = detachedFile+'.'+crypto.randomUUID()+'.tmp';
      fs.writeFileSync(temp,JSON.stringify([...ids]),{mode:0o600,flag:'wx'});
      fs.renameSync(temp,detachedFile);
      detached = ids;
    }
    if (method === 'thread/list') return {...result,data:result.data.map(thread=>({...membership(thread),...(result.readStates?.[thread.id]?{readState:result.readStates[thread.id]}:{})}))};
    if (['thread/resume','thread/read','thread/metadata/update'].includes(method) && result.thread) return {...result,thread:membership(result.thread)};
    return result;
  }
  async function events(signal) {
    try {
      while (!signal.aborted) {
        const page = await forge.request('remoteChat.events', { after: cursor, connectionEpoch: epoch, waitMs: 20000 }, { signal });
        if (signal.aborted) break;
        cursor = page.cursor; setEpoch(page.connectionEpoch);
        if (page.reset) send({ type: 'reset', connectionEpoch:epoch });
        for (const event of page.events) {
          if(['promptPrediction/update','webPlugins/event','webPlugins/invalidated'].includes(event.method)) {
            if(predictionViews.has(event.params?.clientId)||pluginClients.has(event.params?.clientId))send({type:'event',event,clientId:event.params.clientId});
          } else send({ type: 'event', event });
        }
      }
    } catch (error) { if (!signal.aborted) {
      failure = errorValue(error).message;
      log('warning', '宿主事件连接中断（' + codeOf(error) + '）');
      socket?.close(1011, '宿主事件连接中断');
    } }
  }
  function schedule(reason) {
    if (stopped || !config) return;
    const delay = Math.min(30, 2 ** Math.min(attempts++, 5));
    log('warning', reason + '，' + delay + ' 秒后第 ' + attempts + ' 次重连');
    clearTimeout(retry); retry = setTimeout(connect, delay * 1000); retry.unref?.();
  }
  // Background sockets belong to activation, beyond a configure/reconnect RPC's lifetime.
  const connect = AsyncResource.bind(async function connect() {
    if (stopped || connecting || socket?.readyState === WebSocket.OPEN || !config) return;
    connecting = true; clearTimeout(retry);
    controller = new AbortController();
    const {signal} = controller;
    try {
      const boot = await forge.request('remoteChat.bootstrap', {}, {signal});
      if (signal.aborted) return;
      localFilesAvailable=boot.localTrash===true;
      if (!boot.connected) throw Object.assign(Error('本机 Codex 连接尚未就绪'), {code:'HOST_NOT_READY'});
      cursor = boot.cursor; setEpoch(boot.connectionEpoch);
      const url = config.url.replace(/^http/, 'ws') + '/ws/device';
      const ws = new WebSocket(url, { headers: { Authorization: `Bearer ${config.token}` }, maxPayload: 2 * 1024 * 1024, handshakeTimeout: 15000 });
      socket = ws;
      let heartbeat, reason;
      const watch = () => {
        if (socket !== ws || ws.readyState !== WebSocket.OPEN) return;
        clearTimeout(heartbeat);
        heartbeat = setTimeout(() => {
          if (socket !== ws || ws.readyState !== WebSocket.OPEN) return;
          reason = failure = '中转心跳超时（' + heartbeatTimeoutMs / 1000 + ' 秒）';
          ws.terminate();
        }, heartbeatTimeoutMs);
        heartbeat.unref?.();
      };
      ws.on('open', () => {
        if (socket !== ws) return;
        log('info', attempts ? '中转重连成功（第 ' + attempts + ' 次）' : '中转连接成功');
        connecting = false; attempts = 0; failure = null;
        watch(); void events(signal);
      });
      ws.on('ping', watch);
      ws.on('message', bytes => {
        if (socket !== ws) return;
        let message; try { message = JSON.parse(bytes.toString()); } catch { ws.close(1007); return; }
        if(message.type==='browser/closed'){files.close(message.clientId);void closePrediction(message.clientId);void closePlugins(message.clientId);return;}
        if (message.type !== 'call') return;
        const { id, requestId, method, params, clientId } = message;
        const signature = crypto.createHash('sha256').update(JSON.stringify({ method, params, clientId })).digest('hex');
        // Transport IDs de-duplicate messages. Approval IDs also guard across
        // browser reconnects and transport cache eviction.
        const previous = completed.get(requestId);
        if (previous && previous.signature !== signature) return send({ type:'reply', id, error:{code:'REQUEST_ID_CONFLICT',message:'重复请求内容不一致'} });
        const promise = previous?.promise || (method === 'respond'
          ? respond(params, signature)
          : dispatch(method, params, clientId).then(result => ({result}), error => ({error:errorValue(error)})));
        if (!previous && method!=='files/read' && method!=='files/list') { completed.set(requestId, { signature, promise }); if (completed.size > 256) completed.delete(completed.keys().next().value); }
        const approvalEpoch = epoch;
        promise.then(value => {
          if (socket !== ws) return;
          if (approvalEpoch !== epoch) {
            value = method === 'respond' ? unknownApproval() : {error:{code:'STALE_CONNECTION', message:'宿主连接已变化，请重新同步'}};
          }
          send({type:'reply',id,...value});
        });
      });
      ws.on('error', error => {
        if (socket !== ws) return;
        reason ??= '中转连接错误（' + codeOf(error) + '）';
        failure = error.code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ? 'HTTPS 证书验证失败' : error.message;
      });
      ws.on('close', code => {
        clearTimeout(heartbeat);
        if (socket !== ws) return;
        connecting = false; controller.abort(); files.close(); socket = null;
        void closePredictions(); void closePluginClients();
        schedule(reason || '中转连接关闭（' + code + '）');
      });
    } catch (error) {
      if (signal.aborted) return;
      connecting = false; failure = errorValue(error).message;
      schedule('连接初始化失败（' + codeOf(error) + '）');
    }
  });
  async function stop() { stopped = true; clearTimeout(retry); attempts = 0; controller?.abort(); transfers.stop(); files.close(); const ws = socket; socket = null; ws?.close(1000, '插件已停用'); ws?.terminate(); connecting = false; await Promise.all([closePredictions(),closePluginClients()]); }
  async function configure(value) {
    const next = validate(value); await stop();
    fs.mkdirSync(path.dirname(connectionFile), { recursive: true, mode: 0o700 });
    fs.writeFileSync(connectionFile, JSON.stringify(next), { mode: 0o600 }); config = next; stopped = false; void connect(); return status();
  }
  async function start() {
    config = null; failure = null;
    try { config = validate(JSON.parse(fs.readFileSync(connectionFile, 'utf8'))); } catch (error) { if (error.code !== 'ENOENT') failure = '连接配置读取失败：' + error.message; }
    if (config) void connect();
  }
  return { status, configure, start, stop, async disconnect() { await stop(); if (fs.existsSync(connectionFile)) fs.unlinkSync(connectionFile); config = null; return status(); }, async reconnect() { await stop(); stopped = false; await start(); return status(); } };
}
exports.createConnector = createConnector;
exports.activate = forge => {
  const connector = createConnector(forge);
  for (const method of ['status','configure','disconnect','reconnect']) forge.handle(method, args => connector[method](args));
  forge.onDispose(() => connector.stop()); void connector.start();
};
