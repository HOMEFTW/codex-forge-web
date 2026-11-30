const {test}=require('node:test'),assert=require('node:assert/strict');
test('left sidebar keeps main chats and forks, excluding orphaned and review subagents',async()=>{
 const {mainThreads}=await import('../src/subagents.js');
 const rows=[{id:'main'},{id:'child',parentThreadId:'main'},{id:'review',source:{subAgent:'review'}},{id:'orphan',source:{subAgent:{thread_spawn:{parent_thread_id:'missing'}}}},{id:'compact',source:{subAgent:'compact'}},{id:'fork',forkedFromId:'main'}];
 assert.deepEqual(mainThreads(rows).map(t=>t.id),['main','fork']);
});
test('subagents retain native parent/name/role and never infer parents from forks',async()=>{
 const {agentInfo}=await import('../src/subagents.js');
 assert.deepEqual(agentInfo({parentThreadId:'A',agentNickname:'检查员',agentRole:'reviewer'}),{parentId:'A',name:'检查员',role:'reviewer',path:null});
 assert.deepEqual(agentInfo({source:{subAgent:{thread_spawn:{parent_thread_id:'A',agent_nickname:'旧代理',agent_role:'worker',agent_path:'/root/check'}}}}),{parentId:'A',name:'旧代理',role:'worker',path:'/root/check'});
 assert.equal(agentInfo({forkedFromId:'A'}),null);
});
test('tree keeps children below parents, visible orphans and all paginated rows without duplication',async()=>{
 const {threadTree}=await import('../src/subagents.js');
 const rows=[{id:'C',parentThreadId:'B'},{id:'B',parentThreadId:'A'},{id:'orphan',parentThreadId:'missing'},{id:'A'},{id:'fork',forkedFromId:'A'}];
 assert.deepEqual(threadTree(rows).map(r=>[r.thread.id,r.depth]),[['orphan',0],['A',0],['B',1],['C',2],['fork',0]]);
 const corrupt=threadTree([{id:'A',parentThreadId:'B'},{id:'B',parentThreadId:'A'}]);assert.equal(corrupt.length,2);
});
test('collaboration cards merge actual thread metadata and live status over the old tool snapshot',async()=>{
 const {agentEntries}=await import('../src/subagents.js');
 const item={type:'collabAgentToolCall',receiverThreadIds:['B'],agentsStates:{B:{status:'running',message:'旧回复'}},model:'model'};
 const [agent]=agentEntries(item,[{id:'B',parentThreadId:'A',agentNickname:'核对员',status:{type:'idle'}}]);
 assert.equal(agent.name,'核对员');assert.equal(agent.status,'idle');assert.equal(agent.message,'旧回复');assert.equal(agent.model,'model');
 assert.equal(agentEntries({type:'subAgentActivity',agentThreadId:'C',agentPath:'/root/test',kind:'started'},[])[0].status,'running');
});
