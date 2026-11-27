const $ = id => document.getElementById(id);
const api = window.CodexForge;
let current;
async function refresh() { try { current = await api.backend.call('status'); $('status').textContent = current.connected ? '已连接，网页可用' : current.configured ? '正在连接…' : '尚未配置'; $('dot').classList.toggle('on', current.connected); if (!document.activeElement?.matches('input') && current.url) $('url').value = current.url; $('error').textContent = current.error || ''; } catch (error) { $('error').textContent = error.message; } }
async function save() { if (!$('form').reportValidity()) return; try { await api.backend.call('configure', { url: $('url').value, token: $('token').value }); $('token').value = ''; await refresh(); } catch (error) { $('error').textContent = error.message; } }
// The host sandbox blocks form submission before a submit handler can run.
$('save').onclick = save;
$('form').onsubmit = event => event.preventDefault();
$('form').onkeydown = event => { if (event.key === 'Enter' && !event.isComposing && event.target?.matches('input')) { event.preventDefault(); return save(); } };
$('retry').onclick = async () => { await api.backend.call('reconnect'); await refresh(); };
$('disconnect').onclick = async () => { await api.backend.call('disconnect'); $('url').value = ''; await refresh(); };
$('open').onclick = async () => { if (current?.url) await api.browser.open(current.url); };
const interval = setInterval(refresh, 2500); api.events.on('dispose', () => clearInterval(interval)); refresh();
