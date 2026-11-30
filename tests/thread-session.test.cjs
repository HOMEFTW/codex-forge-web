const {test}=require('node:test'),assert=require('node:assert/strict');

test('viewing a live Guardian reads metadata and paginated history without resuming it',async()=>{
 const {loadThreadSession,loadHistoryPage}=await import('../src/history.js');
 const thread={id:'guardian',source:{subAgent:'review'},parentThreadId:'main',status:{type:'active'}},calls=[];
 const call=async(method,params)=>{
  calls.push({method,params});
  if(method==='thread/resume')throw Error('cannot resume a live Guardian reviewer; use thread/read to inspect it, or resume after its parent is unloaded');
  if(method==='thread/read')return {thread};
  if(method==='thread/turns/list')return {data:[{id:'review-turn',status:'inProgress'}]};
  if(method==='thread/items/list')return {data:[{turnId:'review-turn',item:{id:'review-item',type:'agentMessage',text:'正在核对请求权限。'}}]};
  throw Error('Unexpected method: '+method);
 };
 const session=await loadThreadSession(call,thread);
 assert.equal(session.thread,thread);
 const history=await loadHistoryPage(call,thread.id);
 assert.equal(history.items[0].item.text,'正在核对请求权限。');
 assert.deepEqual(calls.map(c=>c.method),['thread/read','thread/turns/list','thread/items/list']);
 assert.deepEqual(calls[0].params,{threadId:'guardian',includeTurns:false});
});

test('spawned subagents use read while ordinary and forked chats retain resume settings',async()=>{
 const {loadThreadSession}=await import('../src/history.js');const calls=[];
 const call=async(method,params)=>{calls.push({method,params});return {thread:{id:params.threadId},model:'model',reasoningEffort:'high',serviceTier:'fast'};};
 for(const thread of [{id:'child',parentThreadId:'main'},{id:'legacy',source:{subAgent:{thread_spawn:{parent_thread_id:'main'}}}}])await loadThreadSession(call,thread);
 for(const thread of [{id:'main'},{id:'fork',forkedFromId:'main'}]){
  const result=await loadThreadSession(call,thread);assert.equal(result.model,'model');assert.equal(result.serviceTier,'fast');
 }
 assert.deepEqual(calls.map(c=>c.method),['thread/read','thread/read','thread/resume','thread/resume']);
 assert.deepEqual(calls[2].params,{threadId:'main',excludeTurns:true});
});
