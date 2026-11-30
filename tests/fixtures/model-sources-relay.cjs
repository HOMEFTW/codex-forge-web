const path=require('node:path'),crypto=require('node:crypto'),{once}=require('node:events');
const {workerFixture}=require('../../../codex-forge/tests/fixtures/remote-prediction-host.cjs');
const {createRelay,passwordRecord}=require('../../relay/server.cjs');
const sourceIds=['a'.repeat(24),'b'.repeat(24)],baseModel='gpt-6.2-sol';
const aliases=sourceIds.map(id=>'forge-source/'+id+'/'+Buffer.from(baseModel).toString('base64url'));
async function createModelSourcesRelay({port=0,baseModel='gpt-6.2-sol',reasoningLevels}={}){
 const aliases=sourceIds.map(id=>'forge-source/'+id+'/'+Buffer.from(baseModel).toString('base64url'));
 const cleanup=[],f=await workerFixture({after:fn=>cleanup.push(fn)}),requests=[],threads=[{id:'A',name:'来源切换测试',cwd:f.root,status:{type:'idle'}}],history=new Map(),selection=new Map([['A',aliases[0]]]);
 const policy={disabled:[],deleted:[],compacted:false,legacy:false,prune:false};
 const sources=sourceIds.map((id,i)=>({id,name:i?'备用 Key':'工作 · 上海',models:[baseModel],enabled:true,baseUrl:'https://private.invalid',secret:'synthetic-not-a-key'}));
 const catalog=[baseModel,...aliases].map((id,i)=>({id,model:id,displayName:i?sources[i-1].name+' · '+baseModel:'GPT Sol',description:'本地合成模型目录',isDefault:i===0,defaultReasoningEffort:i===2?'low':'medium',supportedReasoningEfforts:(i===1&&reasoningLevels?reasoningLevels:i===2?['low']:['low','medium','high']).map(reasoningEffort=>({reasoningEffort})),serviceTiers:i===2?[]:[{id:'priority',name:'Fast'},{id:'ultrafast',name:'Ultrafast'}]}));
 f.service.modelSources=()=>policy.legacy?[]:sources.filter(s=>!policy.deleted.includes(s.id)).map(s=>({...s,enabled:!policy.disabled.includes(s.id)}));
 f.settings.enabled=false;
 const checkModel=model=>{const id=sourceIds[aliases.indexOf(model)];if(id&&policy.deleted.includes(id))throw Error('API 来源已删除');if(id&&policy.disabled.includes(id))throw Error('API 来源已停用');};
 f.native.connection.sendInternalRequest=async({method,params={}})=>{
  requests.push({method,params:structuredClone(params)});
  if(method==='config/read')return {result:{config:{model:baseModel,cwd:f.root}}};
  if(method==='model/list'){
   const data=catalog.filter(entry=>policy.legacy?entry.model===baseModel:!policy.prune||!policy.deleted.includes(sourceIds[aliases.indexOf(entry.model)]));
   const offset=Number(params.cursor||0),limit=Math.min(params.limit||100,2);return {result:{data:data.slice(offset,offset+limit),nextCursor:offset+limit<data.length?String(offset+limit):null}};
  }
  if(method==='project/list')return {result:{data:[]}};
  if(method==='thread/list')return {result:{data:threads}};
  if(method==='thread/start'){checkModel(params.model);const thread={id:'new-'+threads.length,name:'新来源会话',cwd:f.root,status:{type:'idle'}};threads.push(thread);selection.set(thread.id,params.model);return {result:{thread,model:params.model}};}
  const thread=threads.find(t=>t.id===params.threadId)||threads[0];
  if(method==='thread/read')return {result:{thread}};
  if(method==='thread/resume')return {result:{thread,model:policy.legacy?baseModel:selection.get(thread.id),reasoningEffort:'medium',serviceTier:'priority'}};
  if(method==='thread/turns/list')return {result:{data:[{id:'T-'+thread.id,status:'completed'}]}};
  if(method==='thread/items/list')return {result:{data:[...(history.get(thread.id)||[{id:'history-agent',type:'collabAgentToolCall',tool:'spawnAgent',status:'completed',receiverThreadIds:['B'],agentsStates:{B:{status:'completed'}},model:aliases[0]},{id:'history-final',type:'agentMessage',phase:'final_answer',text:'保留的历史回复。'}])].reverse().map(item=>({item,turnId:'T-'+thread.id}))}};
  if(method==='turn/start'){
   checkModel(params.model);if(policy.compacted&&selection.get(thread.id)!==params.model)throw Error('该对话含来源专用加密压缩记录，请用原来源继续或新建对话。');
   selection.set(thread.id,params.model);const turn={id:'T-'+thread.id,status:'completed'};
   const previous=history.get(thread.id)||[],text=params.input.filter(x=>x.type==='text').map(x=>x.text).join('\n');
   history.set(thread.id,[...previous,{id:crypto.randomUUID(),type:'userMessage',content:[{type:'text',text}]},{id:crypto.randomUUID(),type:'agentMessage',phase:'final_answer',text:'隔离回复：'+text}]);
   setTimeout(()=>f.native.notify('turn/completed',{threadId:thread.id,turn}),20);return {result:{turn}};
  }
  throw Error('Unexpected fixture method '+method);
 };
 const origin='http://127.0.0.1'+(port?':'+port:''),password='isolated-model-sources',token=crypto.randomBytes(32).toString('hex');
 const relay=createRelay({origin,deviceToken:token,...passwordRecord(password),webRoot:path.resolve(__dirname,'../../dist/web')});relay.server.listen(port,'127.0.0.1');await once(relay.server,'listening');
 const url='http://127.0.0.1:'+relay.server.address().port,{createConnector}=require('../../dist/plugin/backend.cjs');
 const connector=createConnector({request:(...args)=>f.rpc(...args)},{connectionFile:path.join(f.root,'connection.json'),allowLocal:true});await connector.configure({url,token});
 const deadline=Date.now()+5000;while(!connector.status().connected&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));if(!connector.status().connected)throw Error('Fixture connector did not connect');
 return {...f,url,origin,password,requests,policy,catalog,selection,aliases,sourceIds,baseModel,async close(){await connector.stop();await relay.close();for(const fn of cleanup.reverse())await fn();}};
}
module.exports={createModelSourcesRelay,sourceIds,baseModel,aliases};
