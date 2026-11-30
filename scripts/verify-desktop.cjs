'use strict';
// Read-only verification through the existing desktop connector. Never starts a device connector or a model turn.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { WebSocket } = require('ws');

async function main() {
  const root = path.join(__dirname, '..');
  const knownThreadId = process.argv[2];
  assert(knownThreadId, 'Usage: node scripts/verify-desktop.cjs <thread-id-with-history>');
  const config = JSON.parse(fs.readFileSync(path.join(root, 'output/deployment/connection.local.json'), 'utf8'));
  const password = /访问口令：([^\r\n]+)/.exec(fs.readFileSync(path.join(root, 'output/deployment/网页访问凭据.local.txt'), 'utf8'))?.[1];
  assert(password, 'Local login credential is missing');
  const headers = { Origin: config.url, 'Content-Type': 'application/json' };
  const login = await fetch(config.url + '/api/login', { method: 'POST', headers, body: JSON.stringify({ password }), signal: AbortSignal.timeout(20000) });
  assert.equal(login.status, 200, 'HTTPS login failed');
  const cookie = login.headers.get('set-cookie');
  assert.match(cookie, /Secure/);
  const pending = new Map();
  let socket;
  try {
    socket = new WebSocket(config.url.replace(/^https:/, 'wss:') + '/ws/browser', { headers: { Origin: config.url, Cookie: cookie }, handshakeTimeout: 20000 });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Desktop connection status timed out')), 25000);
      socket.on('message', bytes => {
        const message = JSON.parse(bytes);
        if (message.type === 'status') {
          clearTimeout(timer);
          message.online ? resolve() : reject(Error('Desktop plugin is offline; restart the enabled plugin to load pairing configuration'));
        }
        if (message.type === 'reply') {
          const call = pending.get(message.id);
          if (!call) return;
          clearTimeout(call.timer);
          pending.delete(message.id);
          message.error ? call.reject(Error(message.error.code + ': ' + message.error.message)) : call.resolve(message.result);
        }
      });
      socket.once('error', error => { clearTimeout(timer); reject(error); });
    });
    const call = (method, params = {}) => new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => { pending.delete(id); reject(Error('Timed out: ' + method)); }, 30000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ type: 'call', id, method, params }));
    });
    const bootstrap = await call('bootstrap');
    assert([6,7].includes(bootstrap.apiVersion), 'Expected supported Forge API 6 or 7');
    assert.equal(bootstrap.connected, true);
    assert(bootstrap.methods.includes('thread/items/read'));
    const models = await call('model/list', { limit: 100 });
    assert(models.data?.length, 'No models returned');
    const threads = await call('thread/list', { limit: 50, archived: false, sortKey: 'updated_at', sortDirection: 'desc' });
    assert(threads.data?.length, 'No desktop history returned');
    const thread = await call('thread/read', { threadId: knownThreadId, includeTurns: false });
    assert.equal(thread.thread.id, knownThreadId);
    const turns = await call('thread/turns/list', { threadId: knownThreadId, limit: 1, itemsView: 'summary', sortDirection: 'desc' });
    assert(turns.data?.length, 'No real conversation turns returned');
    const items = await call('thread/items/list', { threadId: knownThreadId, turnId: turns.data[0].id, limit: 3, sortDirection: 'desc', deferOutput: { commandExecution: true, mcpToolCall: true } });
    assert(items.data?.length, 'No real conversation items returned');
    const approvals = await call('pending');
    assert(Array.isArray(approvals.requests));
    const result = {
      time: new Date().toISOString(), origin: config.url, productionDesktopConnected: true,
      apiVersion: bootstrap.apiVersion, capabilityVersion: bootstrap.capabilityVersion,
      modelCount: models.data.length, threadPageCount: threads.data.length,
      knownThreadRead: true, historyItemCount: items.data.length,
      historyItemTypes: [...new Set(items.data.map(value => (value.item || value).type))],
      pendingRequestCount: approvals.requests.length,
      passed: ['https-login-secure-cookie', 'existing-desktop-wss', 'api'+bootstrap.apiVersion+'-bootstrap', 'models', 'real-thread-list', 'known-thread-read', 'real-turn-history', 'real-item-history', 'pending-requests'],
      modelRequestsSent: 0
    };
    fs.writeFileSync(path.join(root, 'output/desktop-verification.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify(result, null, 2));
  } finally {
    for (const call of pending.values()) clearTimeout(call.timer);
    socket?.terminate();
    await fetch(config.url + '/api/logout', { method: 'POST', headers: { Origin: config.url, Cookie: cookie }, signal: AbortSignal.timeout(10000) });
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
