const uncertainApprovalErrors = new Set(['APPROVAL_OUTCOME_UNKNOWN','CONNECTION_LOST','REQUEST_TIMEOUT','DEVICE_OFFLINE','DEVICE_RECONNECTED','TIMEOUT','STALE_CONNECTION','CANCELLED','INTERNAL_ERROR']);
export const isApprovalUncertain = error => error?.uncertain ?? uncertainApprovalErrors.has(error?.code);

export class ChatClient {
  constructor(onState, onEvent) { this.onState = onState; this.onEvent = onEvent; this.pending = new Map(); this.closed = false; this.attempt = 0; }
  connect() {
    clearTimeout(this.timer);
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws/browser`); this.socket = socket;
    socket.onopen = () => { this.attempt = 0; this.onState({ connected: true }); };
    socket.onmessage = ({data}) => {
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
      } else if (message.type === 'status') this.onState({ online: message.online });
      else this.onEvent(message);
    };
    socket.onclose = async () => {
      this.onState({ connected: false, online: false });
      for (const item of this.pending.values()) { clearTimeout(item.timer); item.reject(Object.assign(Error('连接中断。请重新连接后核对聊天记录。'), { code: 'CONNECTION_LOST', uncertain: item.method === 'respond' })); } this.pending.clear();
      if (!this.closed) {
        try { const response = await fetch('/api/session'); if (!(await response.json()).authenticated) { this.onState({ authenticated: false }); return; } } catch {}
        if (!this.closed) this.timer = setTimeout(() => this.connect(), Math.min(15000, 1000 * 2 ** Math.min(4, this.attempt++)));
      }
    };
  }
  call(method, params = {}) {
    if (this.socket?.readyState !== WebSocket.OPEN) return Promise.reject(Object.assign(Error('网页尚未连接'), {code:'BROWSER_OFFLINE', uncertain:false}));
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(Object.assign(Error('请求超时，请刷新聊天核对结果。'), { code: 'REQUEST_TIMEOUT', uncertain: method === 'respond' })); }, method==='prediction'&&params.action==='ready'?145000:95000);
      this.pending.set(id, {resolve,reject,timer,method});
      try { this.socket.send(JSON.stringify({type:'call',id,method,params})); }
      catch (error) {
        clearTimeout(timer); this.pending.delete(id);
        reject(Object.assign(Error(error.message), {code:'BROWSER_OFFLINE', uncertain:false}));
      }
    });
  }
  close() { this.closed = true; clearTimeout(this.timer); this.socket?.close(); }
}
