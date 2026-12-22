const uncertainApprovalErrors = new Set(['APPROVAL_OUTCOME_UNKNOWN','CONNECTION_LOST','REQUEST_TIMEOUT','DEVICE_OFFLINE','DEVICE_RECONNECTED','TIMEOUT','STALE_CONNECTION','CANCELLED','INTERNAL_ERROR']);
export const isApprovalUncertain = error => error?.uncertain ?? uncertainApprovalErrors.has(error?.code);

export class ChatClient {
  constructor(onState, onEvent) { this.onState = onState; this.onEvent = onEvent; this.pending = new Map(); this.closed = false; this.attempt = 0; this.online = false; this.waiters = new Set(); }
  // A mobile file picker can suspend this page past the relay heartbeat.
  // Wake a disconnected browser without replacing a healthy socket.
  wake() {
    if (!this.closed && !this.socket) this.connect();
  }
  waitForDesktop(signal) {
    signal.throwIfAborted();
    if (this.closed) throw new DOMException('连接已关闭','AbortError');
    this.wake();
    if (this.online && this.socket?.readyState === WebSocket.OPEN) return Promise.resolve();
    return new Promise((resolve,reject) => {
      const done = () => {
        this.waiters.delete(done);
        signal.removeEventListener('abort',done);
        if (this.closed || signal.aborted) reject(new DOMException('传输已取消','AbortError'));
        else resolve();
      };
      this.waiters.add(done);
      signal.addEventListener('abort',done,{once:true});
    });
  }
  async prepareUpload(signal) {
    // Only retry a read-only probe. Never replay a write, finish or chat action.
    for (;;) {
      await this.waitForDesktop(signal);
      signal.throwIfAborted();
      const socket=this.socket;
      try {
        const info=await this.call('bootstrap',{},8000);
        signal.throwIfAborted();
        if (this.online && this.socket===socket && socket.readyState===WebSocket.OPEN) return info;
      } catch (error) {
        if (!['CONNECTION_LOST','BROWSER_OFFLINE','DEVICE_OFFLINE','DEVICE_RECONNECTED','REQUEST_TIMEOUT'].includes(error.code)) throw error;
        signal.throwIfAborted();
        if (socket===this.socket && error.code==='DEVICE_OFFLINE') this.online=false;
        if (socket===this.socket && ['REQUEST_TIMEOUT','BROWSER_OFFLINE'].includes(error.code)) {
          if (this.pending.size) throw Error('连接响应较慢，请确认网络后重新上传。');
          socket.close();
        }
      }
    }
  }
  connect() {
    if (this.closed || this.socket) return;
    clearTimeout(this.timer);
    this.online=false;
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws/browser`); this.socket = socket;
    socket.onopen = () => { if(this.socket!==socket||this.closed)return; this.attempt = 0; this.onState({ connected: true }); };
    socket.onmessage = ({data}) => {
      if (this.socket!==socket || this.closed) return;
      const message = JSON.parse(data);
      if (message.type === 'reply') {
        const item = this.pending.get(message.id); if (!item) return;
        clearTimeout(item.timer); this.pending.delete(message.id);
        if (message.error) {
          const {code, message:text, uncertain} = message.error;
          item.reject(Object.assign(Error(text), {code, uncertain}));
        } else if (item.method === 'respond' && message.result?.accepted !== true) {
          item.reject(Object.assign(Error('审批结果待确认，请在桌面端核对'), {code:'APPROVAL_OUTCOME_UNKNOWN', uncertain:true}));
        } else item.resolve(message.result);
      } else if (message.type === 'status') {
        this.online=!!message.online;
        this.onState({ online:this.online });
        if(this.online) for(const done of this.waiters)done();
      } else this.onEvent(message);
    };
    socket.onclose = async () => {
      if (this.socket!==socket) return;
      this.socket=null; this.online=false;
      if(!this.closed)this.onState({ connected: false, online: false });
      for (const item of this.pending.values()) { clearTimeout(item.timer); item.reject(Object.assign(Error('连接中断。请重新连接后核对聊天记录。'), { code: 'CONNECTION_LOST', uncertain: item.method === 'respond' })); } this.pending.clear();
      if (!this.closed) {
        try {
          const response = await fetch('/api/session',{signal:globalThis.AbortSignal?.timeout?.(8000)});
          const session = await response.json();
          if (this.closed || this.socket) return;
          if (!session.authenticated) { this.onState({ authenticated: false }); this.close(); return; }
        } catch {}
        if (!this.closed && !this.socket) this.timer = setTimeout(() => this.connect(), Math.min(15000, 1000 * 2 ** Math.min(4, this.attempt++)));
      }
    };
  }
  call(method, params = {}, timeout) {
    if (this.socket?.readyState !== WebSocket.OPEN) return Promise.reject(Object.assign(Error('网页尚未连接'), {code:'BROWSER_OFFLINE', uncertain:false}));
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(Object.assign(Error('请求超时，请刷新聊天核对结果。'), { code: 'REQUEST_TIMEOUT', uncertain: method === 'respond' })); }, timeout??(method==='prediction'&&params.action==='ready'?145000:95000));
      this.pending.set(id, {resolve,reject,timer,method});
      try { this.socket.send(JSON.stringify({type:'call',id,method,params})); }
      catch (error) {
        clearTimeout(timer); this.pending.delete(id);
        reject(Object.assign(Error(error.message), {code:'BROWSER_OFFLINE', uncertain:false}));
      }
    });
  }
  close() {
    if(this.closed)return;
    this.closed=true; this.online=false; clearTimeout(this.timer);
    this.onState({connected:false,online:false});
    for(const done of this.waiters)done();
    this.socket?.close();
  }
}
