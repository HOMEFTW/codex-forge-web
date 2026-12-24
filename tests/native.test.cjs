'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {once}=require('node:events'),{WebSocket}=require('ws');
const {createHarness}=require('./native-harness.cjs');
test('real native app-server round trip through relay and plugin preserves history, model, effort, speed, steering and approval', {skip:!process.env.FORGE_NATIVE_CODEX,timeout:60000},async t=>{
 const h=await createHarness({executable:process.env.FORGE_NATIVE_CODEX,hold:true});t.after(()=>h.close());
 const login=await fetch(h.origin+'/api/login',{method:'POST',headers:{Origin:h.origin,'Content-Type':'application/json'},body:JSON.stringify({password:'local-test-only'})});
 const ws=new WebSocket(h.origin.replace('http','ws')+'/ws/browser',{headers:{Origin:h.origin,Cookie:login.headers.get('set-cookie')}});
 const pending=new Map(),events=[];let seq=0;
 ws.on('message',bytes=>{const m=JSON.parse(bytes);if(m.type==='reply'){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}}else if(m.type==='event')events.push(m.event);});await once(ws,'open');
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=String(++seq);pending.set(id,{resolve,reject});ws.send(JSON.stringify({type:'call',id,method,params}));});
 const bootstrap=await call('bootstrap');assert.equal(bootstrap.apiVersion,7);assert.equal(bootstrap.defaults.model,'gpt-6.2-sol');
 const models=await call('model/list',{limit:100});assert(models.data.some(m=>m.model==='gpt-6.2-sol'));
 h.service.hostConnection={readAgentMode:()=> 'guardian-approvals'};
 const created=await call('thread/start',{cwd:h.root,model:'gpt-6.2-sol'});const threadId=created.thread.id;
 assert.equal(created.approvalsReviewer,'auto_review');assert.equal(created.sandbox.type,'workspaceWrite');
 assert.deepEqual(created.runtimeWorkspaceRoots,[h.root]);
 const started=await call('turn/start',{threadId,input:[{type:'text',text:'HOLD_RESPONSE 首条网页消息',text_elements:[]}],model:'gpt-6.2-sol',effort:'high',serviceTier:'priority',serviceTierForTurn:'priority',clientUserMessageId:'web-test-1',collaborationMode:{mode:'default',settings:{model:'gpt-6.2-sol',reasoning_effort:'high',developer_instructions:null}}});
 const turnId=started.turn.id;
 await call('turn/steer',{threadId,expectedTurnId:turnId,input:[{type:'text',text:'追加网页指令',text_elements:[]}]});
 const wait=async predicate=>{const deadline=Date.now()+20000;while(!predicate()&&Date.now()<deadline)await new Promise(r=>setTimeout(r,30));assert(predicate(),h.stderr().slice(-2000));};
 await wait(()=>h.requests.length>0);assert.equal(h.requests[0].model,'gpt-6.2-sol');assert.equal(h.requests[0].reasoning.effort,'high');assert.equal(h.requests[0].service_tier,'priority');
 h.release();await wait(()=>events.some(e=>e.method==='turn/completed'&&e.params.turn.id===turnId));
 assert(events.some(e=>e.method==='item/agentMessage/delta'));
 assert(bootstrap.methods.includes('thread/readState/update'));
 const state=(await call('thread/read',{threadId,includeTurns:false})).readState;
 assert.equal(typeof state.revision,'string');
 const unread=(await call('thread/readState/update',{threadId,expectedRevision:state.revision,operation:{type:'unread'}})).readState;
 assert(unread.firstUnread);
 const listState=async()=> (await call('thread/list',{limit:100})).data.find(t=>t.id===threadId)?.readState;
 assert.deepEqual(await listState(),unread);
 const read=(await call('thread/readState/update',{threadId,expectedRevision:unread.revision,operation:{type:'read'}})).readState;
 assert(!read.firstUnread);
 assert.deepEqual(await listState(),read);
 await wait(()=>events.some(e=>e.method==='thread/readState/changed'&&e.params.threadId===threadId&&e.params.readState?.revision===read.revision));
 for(const approvalsReviewer of ['user','auto_review']){
  await call('thread/settings/update',{threadId,approvalsReviewer});
  await wait(()=>events.some(e=>e.method==='thread/settings/updated'&&e.params.threadId===threadId&&e.params.threadSettings.approvalsReviewer===approvalsReviewer));
  const resumed=await call('thread/resume',{threadId,excludeTurns:true});
  assert.equal(resumed.approvalsReviewer,approvalsReviewer);assert.deepEqual(resumed.sandbox,created.sandbox);
 }
 const history=await call('thread/items/list',{threadId,limit:100,sortDirection:'desc'});assert.match(JSON.stringify(history),/首条网页消息/);assert.match(JSON.stringify(history),/追加网页指令/);assert.match(JSON.stringify(history),/连接成功/);
 const deferred=await call('thread/items/list',{threadId,turnId,limit:100,deferOutput:{commandExecution:true,mcpToolCall:true}});
 const entry=deferred.data.find(x=>x.item.type==='agentMessage');assert(entry);
 const detail=await call('thread/items/read',{threadId,turnId,itemIds:[entry.item.id]});assert.match(JSON.stringify(detail),/连接成功/);
 const titles=await call('thread/list',{limit:10,sortKey:'updated_at',sortDirection:'desc'});assert(titles.data.some(x=>x.id===threadId));
 const {loadThreadPage}=await import('../src/thread-list.js');
 for(const method of ['project/create','project/delete','thread/metadata/update'])assert(bootstrap.methods.includes(method));
 const params={name:'Web project',roots:[{path:h.root}],idempotencyKey:require('node:crypto').randomUUID()};
 const {project}=await call('project/create',params);
 const listed=async()=> (await loadThreadPage(call,{project})).data.find(t=>t.id===threadId);
 assert.equal((await call('project/create',params)).project.id,project.id);
 assert((await call('project/list',{})).data.some(p=>p.id===project.id));
 assert(await listed(),'legacy directory history');
 await call('thread/metadata/update',{threadId,projectId:''});
 assert.equal(await listed(),undefined);
 assert((await call('thread/list',{})).data.some(t=>t.id===threadId&&t.projectDetached));
 await call('thread/metadata/update',{threadId,projectId:project.id});
 assert.equal((await listed()).projectId,project.id);
 await call('thread/metadata/update',{threadId,projectId:''});
 assert.equal(await listed(),undefined);
 await call('thread/metadata/update',{threadId,projectId:project.id});
 await call('project/delete',{projectId:project.id});
 await wait(()=>events.some(e=>e.method==='project/changed'&&e.params.changeType==='deleted'&&e.params.projectId===project.id));
 assert(events.some(e=>e.method==='thread/project/updated'&&e.params.projectId===project.id));
 assert(!(await call('project/list',{})).data.some(p=>p.id===project.id));
 assert(require('node:fs').existsSync(h.root));
 const after=(await call('thread/read',{threadId,includeTurns:false})).thread;
 assert.equal(after.projectId,null);assert.equal(after.cwd,h.root);
 const before=h.requests.length;h.hold();
 const next=await call('turn/start',{threadId,input:[{type:'text',text:'HOLD_RESPONSE 第二轮，测试切换模型和停止'}],model:'gpt-6.2-astra',effort:'low',collaborationMode:{mode:'default',settings:{model:'gpt-6.2-astra',reasoning_effort:'low',developer_instructions:null}},serviceTier:null,serviceTierForTurn:'default'});
 await wait(()=>h.requests.length>before);assert.equal(h.requests.at(-1).model,'gpt-6.2-astra');assert.equal(h.requests.at(-1).reasoning.effort,'low');assert(['default',undefined,null].includes(h.requests.at(-1).service_tier));
 await call('turn/interrupt',{threadId,turnId:next.turn.id});await wait(()=>events.some(e=>e.method==='turn/completed'&&e.params.turn.id===next.turn.id&&e.params.turn.status==='interrupted'));
 h.native.humanRequest({id:'approval-native',method:'item/tool/requestUserInput',params:{threadId,turnId,questions:[{id:'answer',header:'选项',question:'请选择',options:[{label:'继续',description:'继续任务'}]}]}});
 const pendingApproval=await call('pending');const approval=pendingApproval.requests[0];assert(approval);assert.equal((await call('respond',{requestId:approval.id,threadId,result:{answers:{answer:{answers:['继续']}}}})).accepted,true);
 assert.equal((await call('pending')).requests.length,0);
 // Exercise slash routes through the same connector as the browser, using the isolated provider.
 const skills=await call('skills/list',{cwds:[h.root]});
 assert(Array.isArray(skills.data[0].skills));
 const mcp=await call('mcpServerStatus/list',{threadId,detail:'toolsAndAuthOnly',limit:50});
 assert(Array.isArray(mcp.data));assert(mcp.data.every(server=>!server.tools&&!server.httpUrl));
 const goal=await call('thread/goal/set',{threadId,objective:'验证项目',origin:'user'});
 assert.equal(goal.goal.objective,'验证项目');
 const review=await call('review/start',{threadId,target:{type:'custom',instructions:'审查项目'}});
 assert(review.turn.id);
 const other=await call('thread/start',{cwd:h.root,model:'gpt-6.2-sol'});
 await call('thread/compact/start',{threadId:other.thread.id});
 await assert.rejects(call('command/exec',{command:'whoami'}),/不支持/);
 // Exercise the real relay, connector, title bridge and native title persistence.
 // The desktop metadata service is simulated, so no provider receives the fixture.
 const readTitle=async()=> (await call('thread/read',{threadId,includeTurns:false})).thread;
 const provisional=(await readTitle()).preview.trim().replace(/\s+/g,' ').slice(0,60).trim();
 await call('thread/name/set',{threadId,name:provisional});
 const manager={
  threadStore:{async hydrateActiveThread(id){assert.equal(id,threadId);}},
  async getCachedConversationMetadata(){return {title:(await readTitle()).name,cwd:h.root};},
  async setThreadTitle(id,title,options){
   assert.equal(id,threadId);assert.deepEqual(options.expectedServerTitles,[provisional]);
   await h.request('thread/name/set',{threadId,name:title});return 'applied';
  }
 };
 const bridge=require('../../codex-forge/runtime/remote-titles-native.cjs').open({manager,assertCurrent(){}});
 const instance={resource:{control:{openForgeRemoteTitles:async()=>bridge}}};
 h.service.managerInstance=instance;h.service.managers={getCurrent:()=>instance};
 h.service.setTitleService({generateTitle:async()=>({title:'网页标题已恢复'})});
 const status=(await call('bootstrap')).titleStatus;
 assert.equal(status.state,'ready');assert.equal(status.canRegenerate,true);
 assert.deepEqual(await call('regenerateTitle',{threadId}),{title:'网页标题已恢复'});
 assert.equal((await readTitle()).name,'网页标题已恢复');
 await assert.rejects(call('regenerateTitle',{threadId}),/当前标题已修改/);
 ws.close();
});
