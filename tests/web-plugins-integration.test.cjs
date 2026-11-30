const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{once}=require('node:events'),{WebSocket}=require('ws');
const {createWebPluginsRelay}=require('./fixtures/web-plugins-relay.cjs');
test('API7 plugin registration, resources, real service writes and invalidation cross relay and real worker',{timeout:20000},async t=>{
 const h=await createWebPluginsRelay(),clients=[];t.after(async()=>{for(const c of clients)c.ws.terminate();await h.close();});
 const login=await fetch(h.url+'/api/login',{method:'POST',headers:{Origin:h.origin,'Content-Type':'application/json'},body:JSON.stringify({password:h.password})});assert.equal(login.status,200);
 async function connect(){const pending=new Map(),events=[];const ws=new WebSocket(h.url.replace('http:','ws:')+'/ws/browser',{headers:{Origin:h.origin,Cookie:login.headers.get('set-cookie')}});ws.on('message',bytes=>{const m=JSON.parse(bytes);if(m.type==='event')events.push(m.event);if(m.type==='reply'){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Object.assign(Error(m.error.message),{code:m.error.code})):p.resolve(m.result);}}});await once(ws,'open');const c={ws,events,call:(method,params)=>new Promise((resolve,reject)=>{const id=crypto.randomUUID();pending.set(id,{resolve,reject});ws.send(JSON.stringify({type:'call',id,method,params}));})};clients.push(c);return c;}
 const a=await connect(),b=await connect(),call=args=>a.call('plugins',args);
 assert.equal((await a.call('bootstrap',{})).webPlugins.version,1);
 const list=await call({action:'list'});assert.equal(list.plugins.length,10);
 for(const id of ['forge.devtools','forge.web-chat'])assert.equal(list.plugins.find(p=>p.id===id).sidebar,false);
 const p=list.plugins.find(p=>p.id==='forge.codex-memory'),opened=await call({action:'open',pluginId:p.id,panelId:p.panels[0].id,threadId:null});
 const {readPluginDocument}=await import('../src/plugin-resource.js');const html=await readPluginDocument(a.call,opened);assert.match(html,/fastCanvasRequest/);assert.match(html,/id="root"/);
 await assert.rejects(b.call('plugins',{action:'resource',handle:opened.handle,offset:0}),/不属于/);
 const invoke=(method,args)=>call({action:'call',handle:opened.handle,method,args});
 const note=await invoke('memory',{method:'create',args:{name:'网页联调备注',content:'原始内容'}});
 await invoke('memory',{method:'write',args:{id:note.id,expectedHash:note.hash,content:'通过网页修改'}});
 assert.equal((await invoke('memory',{method:'read',args:{id:note.id}})).content,'通过网页修改');
 await assert.rejects(invoke('shell.execute',{command:'anything'}),/桌面/);
 h.registry.setEnabled(p.id,false);await h.api.sync();
 const until=Date.now()+5000;while(!a.events.some(e=>e.method==='webPlugins/invalidated')&&Date.now()<until)await new Promise(r=>setTimeout(r,10));
 assert(a.events.some(e=>e.method==='webPlugins/invalidated'&&e.params.handle===opened.handle));assert(!b.events.some(e=>e.method==='webPlugins/invalidated'));
 await assert.rejects(invoke('memory',{method:'catalog',args:{}}));
 assert.equal(h.samples.length,0);
});
