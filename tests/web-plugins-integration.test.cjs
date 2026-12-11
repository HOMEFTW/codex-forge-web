const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{once}=require('node:events'),{WebSocket}=require('ws');
const {createWebPluginsRelay}=require('./fixtures/web-plugins-relay.cjs');
async function connect(h,clients){
 const login=await fetch(h.url+'/api/login',{method:'POST',headers:{Origin:h.origin,'Content-Type':'application/json'},body:JSON.stringify({password:h.password})});assert.equal(login.status,200);
 return async()=>{const pending=new Map(),events=[];const ws=new WebSocket(h.url.replace('http:','ws:')+'/ws/browser',{headers:{Origin:h.origin,Cookie:login.headers.get('set-cookie')}});ws.on('message',bytes=>{const m=JSON.parse(bytes);if(m.type==='event')events.push(m.event);if(m.type==='reply'){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Object.assign(Error(m.error.message),{code:m.error.code})):p.resolve(m.result);}}});await once(ws,'open');const c={ws,events,call:(method,params)=>new Promise((resolve,reject)=>{const id=crypto.randomUUID();pending.set(id,{resolve,reject});ws.send(JSON.stringify({type:'call',id,method,params}));})};clients.push(c);return c;};
}
async function waitFor(check){for(let i=0;i<250;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,20));}assert.fail('Timed out waiting for web relay');}
test('API7 plugin registration, resources, real service writes and invalidation cross relay and real worker',{timeout:20000},async t=>{
 const h=await createWebPluginsRelay(),clients=[];t.after(async()=>{for(const c of clients)c.ws.terminate();await h.close();});
 const login=await connect(h,clients),a=await login(),b=await login(),call=args=>a.call('plugins',args);
 assert.equal((await a.call('bootstrap',{})).webPlugins.version,1);
 const list=await call({action:'list'});assert.equal(list.plugins.length,11);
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

test('API8 Agent Room delivers verified HTML and wake-up events and cancels long polls over the relay',{timeout:20000},async t=>{
 const h=await createWebPluginsRelay(),clients=[];t.after(async()=>{for(const c of clients)c.ws.terminate();await h.close();});
 const a=await (await connect(h,clients))(),call=args=>a.call('plugins',args),pluginId='forge.agent-room';
 const list=await call({action:'list'}),entry=list.plugins.find(item=>item.id===pluginId);
 assert(entry.enabled&&entry.reviewed);assert.equal(entry.panels[0].bridge,'sdk');
 const view=await call({action:'open',pluginId,panelId:'main',threadId:null}),handle=view.handle;
 assert.equal(view.context.hostApiVersion,8);assert.equal(view.cancellable,true);
 const {readPluginDocument}=await import('../src/plugin-resource.js');
 assert.match(await readPluginDocument(a.call,view),/plugin\.forge\.agent-room\.changed/);
 const invoke=(method,args,requestId)=>call({action:'call',handle,method,args,requestId});
 const room=(method,args={},requestId)=>invoke('backend.call',{method,args},requestId);
 const {id:roomId}=await room('configure',{name:'Relay room',cwd:h.root,mode:'discussion',members:[{name:'Lead',title:'Reviewer',engine:'codex',leader:true}]});
 await waitFor(()=>a.events.some(({method,params})=>method==='webPlugins/event'&&params.handle===handle&&params.event.name==='plugin.forge.agent-room.changed'&&params.event.value.roomId===roomId));
 const start=await room('read',{roomId});
 const poll=room('events',{roomId,after:start.room.revision,since:start.messageCursor},12),cancelled=assert.rejects(poll,{code:'CANCELLED'});
 const worker=h.api.backends.workers.get(pluginId);
 await waitFor(()=>worker.calls.size===1);
 assert.deepEqual(await invoke('rpc.cancel',{requestId:12}),{cancelled:true});await cancelled;
 assert.equal(worker.calls.size,0);
 await assert.rejects(room('authorize',{roomId}),{code:'PERMISSION_DENIED'});
 await call({action:'close',handle});await assert.rejects(room('rooms'),{code:'STALE_CONTEXT'});
});

test('the paired browser workspace reuses the verified Agent Room page and approves through its dedicated session',{timeout:20000},async t=>{
 const h=await createWebPluginsRelay({agentRoom:true}),clients=[];t.after(async()=>{for(const c of clients)c.ws.terminate();await h.close();});
 const login=await connect(h,clients),a=await login(),b=await login(),call=args=>a.call('plugins',args);
 const view=await call({action:'room.open'}),{handle,roomApprovals}=view;
 assert.equal(roomApprovals,1);assert.equal(view.nativeRoom,true);assert.equal(view.threadId,null);
 const {readPluginDocument}=await import('../src/plugin-resource.js');
 assert.match(await readPluginDocument(a.call,view),/多智能体聊天室/);
 const room=(method,args={},requestId)=>call({action:'room.call',handle,method,args,requestId});
 const {id:roomId}=await room('configure',{name:'Relay approval',cwd:h.root,mode:'execution',members:[{name:'Lead',title:'Reviewer',engine:'codex',model:'native-stub',leader:true}]});
 const {goalId}=await room('addGoal',{roomId,title:'Fixture goal'});
 await room('post',{roomId,goalId,text:'Inspect the fixture'});
 let live;
 await waitFor(()=>live=h.roomApp.sessions.find(server=>server.turn?.status==='inProgress'));
 const nativeId=await live.request('item/commandExecution/requestApproval',{itemId:'cmd',command:'fixture-only',availableDecisions:['accept','decline']});
 const start=await room('read',{roomId});
 const waiting=start.room.approvals.length?start:await room('events',{roomId,after:start.room.revision,since:start.messageCursor});
 const [{id:approvalId}]=waiting.room.approvals,target={handle,roomId,approvalId};
 const {ticket,approval}=await call({action:'approval.read',...target});
 assert.equal(approval.params.command,'fixture-only');
 const response={action:'approval.respond',...target,ticket,decision:'accept',userConfirmed:true};
 await assert.rejects(b.call('plugins',response),{code:'STALE_CONTEXT'});
 assert.deepEqual(await call(response),{accepted:true});
 assert.deepEqual(live.replies.find(item=>item.id===nativeId)?.value,{decision:'accept'});
 await assert.rejects(call(response),{code:'STALE_REQUEST'});
 live.finish('Fixture complete');
 await assert.rejects(room('authorize',{roomId}),{code:'PERMISSION_DENIED'});
 await call({action:'close',handle});await assert.rejects(room('read',{roomId}),{code:'STALE_CONTEXT'});
});
