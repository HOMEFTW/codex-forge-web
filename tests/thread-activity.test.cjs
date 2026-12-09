const {test}=require('node:test'),assert=require('node:assert/strict');
test('background starts update every list row immediately and survive a stale list response',async()=>{
 const {ThreadActivity}=await import('../src/thread-activity.js'),live=new ThreadActivity();
 const page=[{id:'A',status:{type:'idle'}},{id:'B',status:{type:'idle'}}];
 live.observe({method:'turn/started',params:{threadId:'B',turn:{id:'T1'}}});
 assert.equal(live.apply(page)[1].status.type,'active');assert.equal(live.apply(page)[0].status.type,'idle');
 live.observe({method:'turn/completed',params:{threadId:'B',turn:{id:'T1'}}});assert.equal(live.apply(page)[1].status.type,'idle');
 live.observe({method:'turn/started',params:{threadId:'B',turn:{id:'T1'}}});assert.equal(live.apply(page)[1].status.type,'idle','late start cannot reopen completed turn');
});
test('native thread status is projected for unloaded rows, old completions do not stop a newer turn, reset clears the cache',async()=>{
 const {ThreadActivity}=await import('../src/thread-activity.js'),live=new ThreadActivity();
 live.observe({method:'turn/started',params:{threadId:'B',turn:{id:'T2'}}});
 live.observe({method:'turn/completed',params:{threadId:'B',turn:{id:'T1'}}});assert.equal(live.apply([{id:'B'}])[0].status.type,'active');
 live.observe({method:'thread/status/changed',params:{threadId:'B',status:{type:'active',activeFlags:['waitingOnApproval']}}});assert.deepEqual(live.apply([{id:'B'}])[0].status.activeFlags,['waitingOnApproval']);
 live.observe({method:'thread/status/changed',params:{threadId:'B',status:{type:'idle'}}});assert.equal(live.apply([{id:'B'}])[0].status.type,'idle');
 live.reset();assert.equal(live.apply([{id:'B',status:{type:'active'}}])[0].status.type,'active');
});
