const {test}=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events'),crypto=require('node:crypto'),{WebSocket}=require('ws');
const {createModelSourcesRelay}=require('./fixtures/model-sources-relay.cjs');
test('model sources cross authenticated relay, final connector and real Forge worker without rewriting aliases or falling back',{timeout:20000},async t=>{
 const h=await createModelSourcesRelay();let ws;t.after(async()=>{ws?.terminate();await h.close();});
 const login=await fetch(h.url+'/api/login',{method:'POST',headers:{Origin:h.origin,'Content-Type':'application/json'},body:JSON.stringify({password:h.password})});assert.equal(login.status,200);
 const pending=new Map();ws=new WebSocket(h.url.replace('http:','ws:')+'/ws/browser',{headers:{Origin:h.origin,Cookie:login.headers.get('set-cookie')}});
 ws.on('message',bytes=>{const message=JSON.parse(bytes);if(message.type!=='reply')return;const p=pending.get(message.id);if(p){pending.delete(message.id);message.error?p.reject(Error(message.error.message)):p.resolve(message.result);}});await once(ws,'open');
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=crypto.randomUUID();pending.set(id,{resolve,reject});ws.send(JSON.stringify({type:'call',id,method,params}));});
 let cursor=null,models=[];do{const page=await call('model/list',{limit:100,...cursor?{cursor}:{}});models.push(...page.data);cursor=page.nextCursor;}while(cursor);
 assert.equal(models.length,3);assert.equal(models[0].modelSource,undefined);assert.deepEqual(models[1].modelSource,{id:h.sourceIds[0],name:'工作 · 上海',model:h.baseModel});assert.equal(models[2].model,h.aliases[1]);
 assert.doesNotMatch(JSON.stringify(models),/baseUrl|private\.invalid|synthetic-not-a-key|hasKey|secret/);
 const {thread}=await call('thread/start',{model:h.aliases[0]});assert.equal(h.requests.findLast(x=>x.method==='thread/start').params.model,h.aliases[0]);
 for(const model of [h.baseModel,...h.aliases,h.baseModel]){
  await call('turn/start',{threadId:thread.id,input:[{type:'text',text:'本地合成回合'}],model,effort:'low',serviceTier:'priority',serviceTierForTurn:'priority',collaborationMode:{mode:'default',settings:{model,reasoning_effort:'low',developer_instructions:null}}});
  const params=h.requests.findLast(x=>x.method==='turn/start').params;assert.equal(params.model,model);assert.equal(params.collaborationMode.settings.model,model);assert.equal(params.serviceTier,'priority');assert.equal(params.effort,'low');
 }
 h.policy.disabled=[h.sourceIds[0]];const count=h.requests.filter(x=>x.method==='turn/start').length;
 await assert.rejects(call('turn/start',{threadId:thread.id,model:h.aliases[0],input:[{type:'text',text:'本地失败测试'}]}),/已停用/);assert.equal(h.requests.filter(x=>x.method==='turn/start').length,count+1);assert.equal(h.selection.get(thread.id),h.baseModel);
 h.policy.deleted=[h.sourceIds[1]];await assert.rejects(call('turn/start',{threadId:thread.id,model:h.aliases[1],input:[{type:'text',text:'本地失败测试'}]}),/已删除/);
 h.policy.disabled=[];h.policy.compacted=true;await assert.rejects(call('turn/start',{threadId:thread.id,model:h.aliases[0],input:[{type:'text',text:'本地失败测试'}]}),/加密压缩/);assert.equal(h.selection.get(thread.id),h.baseModel);
 h.policy.legacy=true;assert.deepEqual((await call('model/list',{limit:100})).data.map(m=>m.model),[h.baseModel]);assert.equal(h.samples.length,0);
});
