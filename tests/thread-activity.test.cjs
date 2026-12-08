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

test('client title updates survive stale list and selection snapshots',async()=>{
 const {ThreadActivity}=await import('../src/thread-activity.js'),live=new ThreadActivity();
 const opened={id:'A',name:null,status:{type:'idle'}},other={id:'B',name:'另一会话'};
 live.observe({method:'turn/started',params:{threadId:'A',turn:{id:'T1'}}});
 assert.equal(live.observe({method:'thread/name/updated',params:{threadId:'A',threadName:'客户端生成的标题'}}),true,'apply client title notification');
 assert.equal(live.applyThread(opened).name,'客户端生成的标题');
 const rows=live.apply([opened,other]);
 assert.equal(rows[0].name,'客户端生成的标题');
 assert.equal(rows[0].status.type,'active');
 assert.equal(rows[1].name,'另一会话');
 live.observe({method:'turn/completed',params:{threadId:'A',turn:{id:'T1'}}});
 assert.equal(live.applyThread(opened).name,'客户端生成的标题');
 live.observe({method:'thread/name/updated',params:{threadId:'A',threadName:'手动改名'}});
 assert.equal(live.applyThread(opened).name,'手动改名');
 live.reset();
 assert.equal(live.applyThread({...opened,name:'重新连接后的标题'}).name,'重新连接后的标题');
});
