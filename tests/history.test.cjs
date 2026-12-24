const {test}=require('node:test'),assert=require('node:assert/strict');
test('history pages retain chronology, replace duplicates, and keep distinct repeated deltas',async()=>{
 const {mergeItems,applyEvent}=await import('../src/history.js');
 let items=mergeItems([{id:'later',type:'agentMessage',text:'old'}],[{turnId:'t',item:{id:'earlier',type:'userMessage',content:[]}}],true);
 assert.deepEqual(items.map(i=>i.id),['earlier','later']);
 items=applyEvent(items,{method:'item/agentMessage/delta',params:{itemId:'later',delta:'A'}});items=applyEvent(items,{method:'item/agentMessage/delta',params:{itemId:'later',delta:'A'}});assert.equal(items[1].text,'oldAA');
 items=applyEvent(items,{method:'item/completed',params:{turnId:'t',item:{id:'later',type:'agentMessage',text:'finished'}}});assert.equal(items.length,2);assert.equal(items[1].text,'finished');
 items=applyEvent([...items,{id:'local',type:'userMessage',optimistic:true}],{method:'item/started',params:{item:{id:'real',type:'userMessage'}}});assert.equal(items.some(i=>i.optimistic),false);
});
test('deferred history crosses turns and item pages without losing output markers',async()=>{
 const {loadHistoryPage,unwrapItem}=await import('../src/history.js');
 const calls=[];
 const call=async(method,p)=>{calls.push({method,p});if(method==='thread/turns/list')return p.cursor?{data:[{id:'older'}]}:{data:[{id:'new'}],nextCursor:'older-turn'};
 if(p.turnId==='new')return p.cursor?{data:[{turnId:'new',item:{id:'a'}}]}:{data:[{turnId:'new',outputDeferred:true,item:{id:'b',type:'commandExecution'}}],nextCursor:'older-item'};
 return {data:[{turnId:'older',item:{id:'old'}}]};};
 const first=await loadHistoryPage(call,'thread');assert.equal(unwrapItem(first.items[0]).outputDeferred,true);
 const next=await loadHistoryPage(call,'thread',first.nextCursor);assert.deepEqual(next.items.map(x=>x.item.id),['old','a']);assert.equal(next.nextCursor,null);
 for(const {method,p} of calls)if(method==='thread/items/list'){assert(p.turnId);assert.deepEqual(p.deferOutput,{commandExecution:true,mcpToolCall:true});}
});

test('reasoning item completion clears its running state before the whole turn finishes',async()=>{
 const {applyEvent}=await import('../src/history.js');
 const item={id:'reason',type:'reasoning',summary:[],content:[]};
 const started=applyEvent([],{method:'item/started',params:{turnId:'turn',item}});
 assert.equal(started[0].status,'inProgress');
 const completed=applyEvent(started,{method:'item/completed',params:{turnId:'turn',item}});
 assert.equal(completed[0].status,'completed');assert.equal(completed[0].turnId,'turn');
});

test('token usage stays attached to its thread while switching between conversations',async()=>{
 const {getThreadUsage,updateThreadUsage}=await import('../src/history.js'),cache=new Map();
 updateThreadUsage(cache,'first',{used:42,limit:100});updateThreadUsage(cache,'second',{used:7,limit:80});
 assert.deepEqual(getThreadUsage(cache,'first'),{used:42,limit:100});
 assert.deepEqual(getThreadUsage(cache,'second'),{used:7,limit:80});
 assert.equal(getThreadUsage(cache,'new'),null);
});

test('oversized history retries the same cursor, preserves order and retains the smaller page size',async()=>{
 const {loadHistoryPage}=await import('../src/history.js');
 const sizes=[];
 const read=async(method,p)=>{
  assert.equal(method,'thread/items/list');sizes.push(p.limit);
  if(p.limit>15)throw Object.assign(Error('too large'),{code:'OUTPUT_LIMIT'});
  if(p.cursor==='second')return {data:[{item:{id:'a'}}]};
  assert.equal(p.cursor,'first');
  return {data:[{item:{id:'c'}},{item:{id:'b'}}],nextCursor:'second'};
 };
 const first=await loadHistoryPage(read,'T',{turnId:'turn',itemCursor:'first'});
 const last=await loadHistoryPage(read,'T',first.nextCursor);
 assert.deepEqual([...last.items,...first.items].map(row=>row.item.id),['a','b','c']);
 assert.deepEqual(sizes,[30,15,15]);
 for(const [code,count] of [['OUTPUT_LIMIT',5],['PERMISSION_DENIED',1]]){
  let calls=0;
  await assert.rejects(loadHistoryPage(async()=>{calls++;throw Object.assign(Error('reject'),{code});},'T',{turnId:'turn'}),{code});
  assert.equal(calls,count);
 }
});
