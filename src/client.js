export class ChatClient {
  constructor(onState, onEvent, runtime = 'desktop') { this.onState = onState; this.onEvent = onEvent; this.runtime = runtime; this.pending = new Map(); this.closed = false; this.attempt = 0; }
  connect() {
    clearTimeout(this.timer);
    const route = this.runtime === 'server' ? '/ws/browser?runtime=server' : '/ws/browser';
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}${route}`); this.socket = socket;
    this.verified = false;
    socket.onopen = () => { if(this.closed)return; this.attempt = 0; this.onState({ connected: true }); };
    socket.onmessage = ({data}) => {
      if(this.closed)return;
      const message = JSON.parse(data);
      if (message.type === 'status') {
        this.verified = (message.runtime ?? 'desktop') === this.runtime;
        this.onState({ online: this.verified && message.online, runtimes: message.runtimes });
        return;
      }
      if (!this.verified) return;
      if (message.type === 'reply') {
        const item = this.pending.get(message.id); if (!item) return;
        clearTimeout(item.timer); this.pending.delete(message.id);
        message.error ? item.reject(Object.assign(Error(message.error.message), {code:message.error.code})) : item.resolve(message.result);
      } else this.onEvent(message);
    };
    socket.onclose = async () => {
      this.verified = false;
      if(!this.closed)this.onState({ connected: false, online: false });
      for (const item of this.pending.values()) { clearTimeout(item.timer); item.reject(Error('连接中断。请重新连接后核对聊天记录。')); } this.pending.clear();
      if (!this.closed) {
        try { const response = await fetch('/api/session'); if (!(await response.json()).authenticated) { if(!this.closed)this.onState({ authenticated: false }); return; } } catch {}
        if(!this.closed)this.timer = setTimeout(() => this.connect(), Math.min(15000, 1000 * 2 ** Math.min(4, this.attempt++)));
      }
    };
  }
  call(method, params = {}) {
    if (!this.verified || this.socket?.readyState !== WebSocket.OPEN) return Promise.reject(Error('网页尚未连接到所选运行端'));
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(Error('请求超时，请刷新聊天核对结果。')); }, method==='prediction'&&params.action==='ready'?145000:95000);
      this.pending.set(id, {resolve,reject,timer});
      this.socket.send(JSON.stringify({type:'call',id,method,params}));
    });
  }
  close() { this.closed = true; clearTimeout(this.timer); this.socket?.close(); }
}
