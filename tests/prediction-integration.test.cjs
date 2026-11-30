'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {once}=require('node:events'),{WebSocket}=require('ws');
const {createPredictionRelay}=require('./fixtures/prediction-relay.cjs');
const until=async check=>{const deadline=Date.now()+4000;while(!check()&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));assert(check(),'Expected prediction state');};
test('authenticated browsers use existing prediction host through packaged connector; share once and cancel independently',{timeout:15000},async t=>{
 const h=await createPredictionRelay({bundled:true}),clients=[];t.after(async()=>{clients.forEach(c=>c.ws.terminate());await h.close();});
 const login=await fetch(h.url+'/api/login',{method:'POST',headers:{Origin:h.origin,'Content-Type':'application/json'},body:JSON.stringify({password:h.password})});assert.equal(login.status,200);
 async function browser(){
  const pending=new Map(),events=[];const ws=new WebSocket(h.url.replace('http:','ws:')+'/ws/browser',{headers:{Origin:h.origin,Cookie:login.headers.get('set-cookie')}});
  ws.on('message',bytes=>{const m=JSON.parse(bytes);if(m.type==='event')events.push(m.event);if(m.type==='reply'){const p=pending.get(m.id);pending.delete(m.id);if(p)m.error?p.reject(Object.assign(Error(m.error.message),{code:m.error.code})):p.resolve(m.result);}});await once(ws,'open');
  const client={ws,events,call:(params,method='prediction')=>new Promise((resolve,reject)=>{const id=crypto.randomUUID();pending.set(id,{resolve,reject});ws.send(JSON.stringify({type:'call',id,method,params}));})};clients.push(client);return client;
 }
 const a=await browser(),b=await browser();assert.equal((await a.call({},'bootstrap')).promptPrediction.state,'ready');
 h.complete();assert.equal((await a.call({action:'context',threadId:'A',clientId:'spoofed'})).phase,'idle');
 await b.call({action:'context',threadId:'A'});assert.equal(h.samples.length,0,'Old completion must not sample');
 h.complete();await until(()=>a.events.some(e=>e.params.phase==='offer')&&b.events.some(e=>e.params.phase==='offer'));
 const offer=c=>c.events.findLast(e=>e.method==='promptPrediction/update'&&e.params.phase==='offer').params;
 const ia=offer(a),ib=offer(b);assert.notEqual(ia.clientId,ib.clientId);assert(a.events.every(e=>e.method!=='promptPrediction/update'||e.params.clientId===ia.clientId));
 const ready=(c,s)=>c.call({action:'ready',threadId:s.threadId,ticket:s.ticket,generation:s.generation,expectedText:''});
 const ra=ready(a,ia),rb=ready(b,ib);await until(()=>h.samples.length===1);await until(()=>[...h.host.samples.values()][0].consumers.size===2);
 a.ws.close();await once(a.ws,'close');await until(()=>h.service.predictions.clients.size===1);assert.equal(h.samples[0].aborted,false);
 h.samples[0].resolve('请继续核对剩余项目');assert.equal((await rb).text,'请继续核对剩余项目');
 const accepted=await b.call({action:'accept',threadId:'A',ticket:ib.ticket,generation:ib.generation,expectedText:''});assert.equal(accepted.text,'请继续核对剩余项目');assert.equal(h.modelRequests(),0);
 await assert.rejects(b.call({action:'status',model:'anything'}),/额外参数/);
 h.complete();await until(()=>offer(b).ticket!==ib.ticket);const last=ready(b,offer(b));await until(()=>h.samples.length===2);
 await b.call({action:'context',threadId:null});await last;assert.equal(h.samples[1].aborted,true);
 h.policy({paused:true});assert.equal((await b.call({},'bootstrap')).promptPrediction.state,'paused');
 h.policy({paused:false,enabled:false});assert.equal((await b.call({},'bootstrap')).promptPrediction.state,'disabled');
 // No replay or source turns are submitted when a browser closes mid-prediction.
 void ra;assert.equal(h.modelRequests(),0);
});

test('relay connector uses real Forge API manager and worker after context RPC has returned',{timeout:15000},async t=>{
 const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
 const {workerFixture}=require('../../codex-forge/tests/fixtures/remote-prediction-host.cjs');
 const {createRelay,passwordRecord}=require('../relay/server.cjs'),{createConnector}=require('../dist/plugin/backend.cjs');
 const f=await workerFixture(t),root=fs.mkdtempSync(path.join(os.tmpdir(),'forge-web-prediction-worker-')),token=crypto.randomBytes(32).toString('hex'),origin='http://127.0.0.1';
 const relay=createRelay({origin,deviceToken:token,...passwordRecord('worker-test')});relay.server.listen(0,'127.0.0.1');await once(relay.server,'listening');
 const url=origin+':'+relay.server.address().port,connector=createConnector({request:(...args)=>f.rpc(...args)},{allowLocal:true,connectionFile:path.join(root,'connection.json')});
 let ws;t.after(async()=>{ws?.terminate();await connector.stop();await relay.close();fs.rmSync(root,{recursive:true,force:true});});
 await connector.configure({url,token});await until(()=>connector.status().connected);
 const login=await fetch(url+'/api/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({password:'worker-test'})});
 const pending=new Map(),events=[];ws=new WebSocket(url.replace('http:','ws:')+'/ws/browser',{headers:{Origin:origin,Cookie:login.headers.get('set-cookie')}});
 ws.on('message',bytes=>{const m=JSON.parse(bytes);if(m.type==='event')events.push(m.event);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}});await once(ws,'open');
 const call=params=>new Promise((resolve,reject)=>{const id=crypto.randomUUID();pending.set(id,{resolve,reject});ws.send(JSON.stringify({type:'call',id,method:'prediction',params}));});
 await call({action:'context',threadId:'A'});f.observe('T-worker');await until(()=>events.some(e=>e.params.phase==='offer'));
 const s=events.find(e=>e.params.phase==='offer').params,args={threadId:'A',ticket:s.ticket,generation:s.generation,expectedText:''};
 const result=call({action:'ready',...args});await until(()=>f.samples.length===1);f.samples[0].resolve('{"suggestion":"继续检查"}');assert.equal((await result).text,'继续检查');
 assert.equal((await call({action:'accept',...args})).text,'继续检查');
 assert(f.native.calls.every(c=>!['turn/start','thread/start'].includes(c.method)));
 const closed=once(ws,'close');ws.close();await closed;await until(()=>f.service.predictions.clients.size===0);
});
