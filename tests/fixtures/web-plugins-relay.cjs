const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{once}=require('node:events');
const {fixture}=require('../../../codex-forge/tests/fixtures/web-plugins-host.cjs');
const {createRelay,passwordRecord}=require('../../relay/server.cjs');
async function createWebPluginsRelay({port=0,example=false,conversations=false,agentRoom=false}={}){
 const cleanup=[],f=await fixture({after:fn=>cleanup.push(fn)},{example}),origin='http://127.0.0.1'+(port?':'+port:''),password='isolated-web-plugins',token=crypto.randomBytes(32).toString('hex');
 const roomApp=agentRoom?require('../../../codex-forge/tests/fixtures/agent-room-app.cjs').appFixture():null;
 if(roomApp)Object.assign(f.api.agentSessions,{executable:process.execPath,serverFactory:roomApp.serverFactory,adaptCatalog:false});
 const original=f.native.connection.sendInternalRequest,thread={id:'A',name:'插件联调会话',cwd:f.root,status:{type:'idle'}},requests=[];
 const debugImage=path.join(f.root,'debug-screenshot.jpg');
 if(conversations)fs.copyFileSync(path.join(__dirname,'screenshot.jpg'),debugImage);
 const threads=[thread,...conversations?[
  {id:'B',name:'核对子任务',parentThreadId:'A',agentNickname:'检查员',agentRole:'reviewer',cwd:f.root,status:{type:'idle'},preview:'核对接口与页面'},
  {id:'C',source:{subAgent:{thread_spawn:{parent_thread_id:'B',agent_nickname:'测试员',agent_role:'worker',depth:2}}},cwd:f.root,status:{type:'idle'},preview:'运行回归测试',archived:true},
  {id:'G',name:'Guardian review',source:{subAgent:'review'},cwd:f.root,status:{type:'active'}}
 ]:[]];
 const transcript={A:[
  {id:'receive-native',type:'functionCallOutput',name:'send_message_to_thread',namespace:'codex_app',output:'<codex_delegation>\n<source_thread_id>B</source_thread_id>\n<input>原生返回消息：请核对 &lt;button&gt; &amp; 完成联调。</input>\n</codex_delegation>',startedAtMs:1000,completedAtMs:1001},
  {id:'receive',type:'userMessage',content:[{type:'inputText',text:'<codex_delegation><source_thread_id>B</source_thread_id><input>已核对 &lt;button&gt; &amp; 等待联调</input></codex_delegation>'}]},
  {id:'send',type:'mcpToolCall',tool:'send_message_to_thread',arguments:{threadId:'B',prompt:'请检查移动端页面'},status:'completed'},
  {id:'spawn',type:'collabAgentToolCall',tool:'spawnAgent',senderThreadId:'A',receiverThreadIds:['B'],agentsStates:{B:{status:'running',message:'已开始检查'}},status:'completed',prompt:'核对接口与页面',model:'fixture'},
  {id:'review',type:'subAgentActivity',agentThreadId:'G',agentPath:'Guardian review',kind:'started'},
  {id:'debug-image',type:'imageView',path:debugImage},
  {id:'final-A',type:'agentMessage',phase:'final_answer',text:'主会话的最终回复：页面已核对。'}
 ],B:[{id:'received-B',type:'userMessage',content:[{type:'inputText',text:'<codex_delegation><source_thread_id>A</source_thread_id><input>请检查移动端页面</input></codex_delegation>'}]},{id:'answer-B',type:'agentMessage',text:'子代理的完整回复：已完成接口检查。',phase:'final_answer'}],C:[{id:'answer-C',type:'agentMessage',text:'嵌套子代理测试已通过。',phase:'final_answer'}],G:[{id:'review-G',type:'agentMessage',text:'Guardian 正在核对本次操作。',phase:'commentary'}]};
 f.native.connection.sendInternalRequest=async message=>{
  const method=message.method,params=message.params||{},selected=threads.find(t=>t.id===params.threadId)||thread;
  if(method.startsWith('thread/'))requests.push({method,threadId:params.threadId});
  if(method==='model/list')return {result:{data:[{id:'fixture',model:'fixture',displayName:'隔离模型',supportedReasoningEfforts:[{reasoningEffort:'medium'}]}]}};
  if(method==='project/list')return {result:{data:[]}};
  if(method==='thread/list'){
   const parent=t=>t.parentThreadId||t.source?.subAgent?.thread_spawn?.parent_thread_id;
   const descendant=t=>{for(let id=parent(t);id;id=parent(threads.find(x=>x.id===id)||{}))if(id===params.ancestorThreadId)return true;return false;};
   const kind=t=>t.source?.subAgent==='review'?'subAgentReview':parent(t)?'subAgentThreadSpawn':'appServer';
   return {result:{data:threads.filter(t=>!!t.archived===!!params.archived&&(!params.sourceKinds?.length||params.sourceKinds.includes(kind(t)))&&(!params.ancestorThreadId||descendant(t)))}};
  }
  if(method==='thread/read')return {result:{thread:selected}};
  if(method==='thread/resume'&&selected.id==='G')throw Error('cannot resume a live Guardian reviewer; use thread/read to inspect it, or resume after its parent is unloaded');
  if(method==='thread/resume'&&!params.initialTurnsPage)return {result:{thread:selected,model:'fixture'}};
  if(method==='thread/turns/list')return {result:{data:conversations?[{id:'T-'+selected.id,status:selected.id==='G'?'inProgress':'completed'}]:[]}};
  if(method==='thread/items/list')return {result:{data:conversations?(transcript[selected.id]||[]).map(item=>({turnId:'T-'+selected.id,item,outputDeferred:item.type==='mcpToolCall'})).reverse():[]}};
  if(method==='thread/items/read')return {result:{data:(transcript[selected.id]||[]).filter(item=>params.itemIds.includes(item.id)).map(item=>({turnId:'T-'+selected.id,item,outputDeferred:false}))}};
  return original.call(f.native.connection,message);
 };
 for(const entry of f.registry.entries.values()){const id=entry.manifest.id;f.registry.recordReview(id);f.registry.setEnabled(id,true);}await f.api.sync();
 const relay=createRelay({origin,deviceToken:token,...passwordRecord(password),webRoot:path.resolve(__dirname,'../../dist/web')});relay.server.listen(port,'127.0.0.1');await once(relay.server,'listening');
 const url='http://127.0.0.1:'+relay.server.address().port,{createConnector}=require('../../dist/plugin/backend.cjs');
 const connector=createConnector({request:(...args)=>f.rpc(...args)},{connectionFile:path.join(f.root,'web-connection.json'),allowLocal:true});await connector.configure({url,token});
 const until=Date.now()+5000;while(!connector.status().connected&&Date.now()<until)await new Promise(r=>setTimeout(r,10));if(!connector.status().connected)throw Error('Web plugin fixture not connected');
 return {...f,url,origin,password,connector,requests,roomApp,async close(){await connector.stop();await relay.close();for(const fn of cleanup.reverse())await fn();}};
}
module.exports={createWebPluginsRelay};
