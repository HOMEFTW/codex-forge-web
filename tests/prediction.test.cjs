const {test}=require('node:test'),assert=require('node:assert/strict');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function setup(){
 const {PredictionClient}=await import('../src/prediction.js'),calls=[],pending=[];let view;
 const call=(method,params)=>{calls.push({method,...params});return new Promise((resolve,reject)=>pending.push({params,resolve,reject}));};
 const client=new PredictionClient(call,state=>{view=state});
 const settle=(action,result)=>{const i=pending.findIndex(p=>p.params.action===action);assert(i>=0,action);pending.splice(i,1)[0].resolve(result);};
 return {client,calls,pending,settle,view:()=>view};
}
const snapshot=(phase='offer',extra={})=>({clientId:'browser',threadId:'A',generation:2,phase,ticket:'ticket',sourceTurnId:'T',text:null,error:null,...extra});
test('prediction waits for a host offer; ready runs once and acceptance only returns an editable draft',async()=>{
 const h=await setup();h.client.context('A');h.settle('context',snapshot('idle',{generation:1,ticket:null}));await tick();
 assert.deepEqual(h.calls.map(c=>c.action),['context']);
 h.client.event(snapshot());h.client.event(snapshot());assert.equal(h.calls.filter(c=>c.action==='ready').length,1);
 h.settle('ready',snapshot('suggestion',{text:'继续核对结果'}));await tick();assert.equal(h.view().text,'继续核对结果');
 const accepted=h.client.accept();h.settle('accept',snapshot('accepted',{text:'继续核对结果',expectedText:''}));assert.equal(await accepted,'继续核对结果');
 assert.equal(h.view(),null);assert(h.calls.every(c=>c.method==='prediction'));
});
test('typing, switching, hiding and disconnecting discard late prediction and acceptance results',async()=>{
 for(const action of ['input','switch','hide','disconnect']){
  const h=await setup();h.client.context('A');h.settle('context',snapshot());await tick();
  h.client.context(action==='switch'?'B':null);
  h.settle('ready',snapshot('suggestion',{text:'迟到结果'}));await tick();assert.equal(h.view(),null,action);
 }
 const h=await setup();h.client.context('A');h.settle('context',snapshot('suggestion',{text:'旧草稿'}));await tick();
 const accepted=h.client.accept();h.client.context(null);h.settle('accept',snapshot('accepted',{text:'旧草稿'}));assert.equal(await accepted,null);
});
test('Esc dismisses without retry; a new round can offer again and older messages cannot replace it',async()=>{
 const h=await setup();h.client.context('A');h.settle('context',snapshot());await tick();h.client.dismiss();
 h.settle('ready',snapshot('suggestion',{text:'被关闭'}));await tick();h.client.event(snapshot());assert.equal(h.view(),null);assert.equal(h.calls.filter(c=>c.action==='ready').length,1);
 h.client.event(snapshot('offer',{generation:4,ticket:'next',sourceTurnId:'T2'}));
 h.client.event(snapshot('suggestion',{text:'旧结果'}));assert.notEqual(h.view()?.text,'旧结果');assert.equal(h.calls.filter(c=>c.action==='ready').length,2);
});
test('offers arriving while context binds are retained; stale status does not regress a suggestion',async()=>{
 const h=await setup();h.client.context('A');h.client.event(snapshot());h.settle('context',snapshot('idle',{generation:1,ticket:null}));await tick();
 h.client.event(snapshot('suggestion',{text:'完成'}));h.settle('ready',snapshot('pending'));await tick();assert.equal(h.view().text,'完成');
});
