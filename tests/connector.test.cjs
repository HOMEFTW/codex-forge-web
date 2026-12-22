'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createConnector}=require('../plugin/backend.cjs');
const {AsyncLocalStorage}=require('node:async_hooks'),{WebSocketServer}=require('ws'),{once}=require('node:events');
test('unconfigured plugin stays offline and rejects insecure public destinations',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'forge-web-connector-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 let calls=0;const c=createConnector({request:async()=>{calls++;}},{connectionFile:path.join(folder,'connection.json')});t.after(()=>c.stop());await c.start();
 assert.equal(c.status().configured,false);assert.equal(calls,0);
 await assert.rejects(c.configure({url:'http://public.example',token:'a'.repeat(32)}),/HTTPS/);
 await assert.rejects(c.configure({url:'https://user:pass@public.example',token:'a'.repeat(32)}));
 await assert.rejects(c.configure({url:'https://public.example/?token=secret',token:'a'.repeat(32)}));
 assert.equal(fs.existsSync(path.join(folder,'connection.json')),false);
});

test('reconnect reloads pairing written after the plugin started',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'forge-web-reconnect-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const connectionFile=path.join(folder,'connection.json');let bootstraps=0;
 const c=createConnector({request:async method=>{assert.equal(method,'remoteChat.bootstrap');bootstraps++;return {connected:false};}},{connectionFile});
 t.after(()=>c.stop());await c.start();assert.equal(c.status().configured,false);
 fs.writeFileSync(connectionFile,JSON.stringify({url:'https://example.test',token:'a'.repeat(32)}));
 await c.reconnect();assert.equal(c.status().configured,true);assert.equal(c.status().url,'https://example.test');assert.equal(bootstraps,1);
 fs.writeFileSync(connectionFile,'invalid json');await c.reconnect();
 assert.equal(c.status().configured,false);assert.match(c.status().error,/连接配置读取失败/);assert.equal(bootstraps,1);
});

test('connection callbacks retain plugin lifecycle context after panel calls finish',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'forge-web-context-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const server=new WebSocketServer({host:'127.0.0.1',port:0});await once(server,'listening');
 const storage=new AsyncLocalStorage();let received;
 const request=async(method,args,{signal}={})=>{
  if(method==='remoteChat.bootstrap')return {connected:true,cursor:0,connectionEpoch:'test'};
  assert.equal(method,'remoteChat.events');received(storage.getStore());
  return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true}));
 };
 const c=createConnector({request},{connectionFile:path.join(folder,'connection.json'),allowLocal:true});
 t.after(async()=>{await c.stop();for(const ws of server.clients)ws.terminate();await new Promise(resolve=>server.close(resolve));});
 for(const method of ['configure','reconnect']){
  const event=new Promise(resolve=>{received=resolve});
  await storage.run({panelCall:method},()=>c[method]({url:'http://127.0.0.1:'+server.address().port,token:'a'.repeat(32)}));
  const observed=await Promise.race([event,new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Event subscription did not start')),3000);timer.unref();event.finally(()=>clearTimeout(timer));})]);
  assert.equal(observed,undefined,'Background events inherited a completed panel call');
 }
});

test('missing relay pings retire a silent connection and reconnect once without replaying a call', {timeout:10000}, async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'forge-web-heartbeat-'));
 const server=new WebSocketServer({host:'127.0.0.1',port:0});await once(server,'listening');
 const logs=[],signals=[],token='isolated-token-'.repeat(3);
 let calls=0,connections=0;
 server.on('connection',()=>connections++);
 const c=createConnector({
  log:(level,message)=>logs.push({level,message}),
  async request(method,args,{signal}={}){
   if(method==='remoteChat.bootstrap')return {connected:true,cursor:0,connectionEpoch:'test'};
   if(method==='remoteChat.events'){
    signals.push(signal);
    return new Promise(resolve=>signal.addEventListener('abort',()=>resolve({}),{once:true}));
   }
   assert.equal(method,'remoteChat.request');calls++;
   return {ok:true,data:[]};
  }
 },{connectionFile:path.join(folder,'connection.json'),allowLocal:true,heartbeatTimeoutMs:1000});
 t.after(async()=>{await c.stop();for(const ws of server.clients)ws.terminate();await new Promise(resolve=>server.close(resolve));fs.rmSync(folder,{recursive:true,force:true});});
 const first=once(server,'connection');
 await c.configure({url:'http://127.0.0.1:'+server.address().port,token});
 const [old]=await first;
 const call=async(ws,id,method)=>{
  const reply=once(ws,'message');
  ws.send(JSON.stringify({type:'call',id,requestId:id,method,params:{text:'private-test-message'}}));
  const response=JSON.parse((await reply)[0]);
  assert.equal(response.error,undefined);assert.equal(response.result.ok,true);
 };
 await call(old,'1','turn/start');
 for(let i=0;i<4;i++){
  await new Promise(resolve=>setTimeout(resolve,300));
  const pong=once(old,'pong');old.ping();await pong;
 }
 assert.equal(connections,1);assert.equal(c.status().connected,true);
 const next=once(server,'connection',{signal:AbortSignal.timeout(4100)});
 const [fresh]=await next;
 await call(fresh,'2','thread/list');
 assert.equal(calls,2);assert.equal(connections,2);
 assert.equal(signals.length,2);assert.equal(signals[0].aborted,true);assert.equal(signals[1].aborted,false);
 assert.equal(c.status().error,null);
 const saved=JSON.stringify(logs);
 assert.match(saved,/心跳超时/);assert.match(saved,/重连成功/);
 for(const value of [token,'private-test-message','127.0.0.1'])assert.equal(saved.includes(value),false);
 await c.disconnect();
 await new Promise(resolve=>setTimeout(resolve,1200));
 assert.equal(connections,2);assert.equal(signals[1].aborted,true);
});

test('approval submissions survive transport duplicates, preserve host errors and reject old receipts', {timeout:5000}, async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'forge-web-approval-'));
 const server=new WebSocketServer({host:'127.0.0.1',port:0});
 await once(server,'listening');
 let publish, release, submissions=0, epoch='first';
 const request=async(method,args,{signal}={})=>{
  if(method==='remoteChat.bootstrap')return {connected:true,cursor:0,connectionEpoch:epoch};
  if(method==='remoteChat.pending')return {requests:[],authoritative:true,connectionEpoch:epoch};
  if(method==='remoteChat.events')return new Promise(resolve=>{
   publish=resolve;signal.addEventListener('abort',()=>resolve({}),{once:true});
  });
  assert.equal(method,'remoteChat.respond');submissions++;
  if(args.requestId==='opaque-validation'&&args.result.decision==='accept')throw Object.assign(Error('超出授权范围'),{code:'PERMISSION_DENIED'});
  if(args.requestId==='opaque-timeout')throw Object.assign(Error('原生请求超时'),{code:'TIMEOUT'});
  if(args.requestId==='opaque-missing')return {};
  if(args.requestId==='opaque-switch')return new Promise(resolve=>{release=resolve;});
  return {accepted:true};
 };
 const connector=createConnector({request},{connectionFile:path.join(folder,'connection.json'),allowLocal:true});
 t.after(async()=>{
  await connector.stop();
  for(const ws of server.clients)ws.terminate();
  await new Promise(resolve=>server.close(resolve));
  fs.rmSync(folder,{recursive:true,force:true});
 });
 const socket=once(server,'connection');
 await connector.configure({url:'http://127.0.0.1:'+server.address().port,token:'a'.repeat(32)});
 const [ws]=await socket;
 const messages=[];
 ws.on('message',data=>messages.push(JSON.parse(data)));
 const wait=async select=>{
  const limit=Date.now()+2000;
  while(Date.now()<limit){const result=messages.find(select);if(result)return result;await new Promise(resolve=>setTimeout(resolve,5));}
  assert.fail('Missing connector message');
 };
 const call=(id, requestId, decision='accept', transport=id, clientId='browser')=>ws.send(JSON.stringify({
  type:'call',id,requestId:transport,method:'respond',clientId,params:{requestId,threadId:'A',result:{decision},userConfirmed:true},
 }));
 const reply=id=>wait(msg=>msg.id===id);
 call('first','opaque-accepted');
 assert.deepEqual((await reply('first')).result,{accepted:true});
 call('duplicate','opaque-accepted','accept','first');
 call('new-transport','opaque-accepted');
 call('different-tab','opaque-accepted','decline','different-tab','another-browser');
 assert.deepEqual((await reply('duplicate')).result,{accepted:true});
 assert.deepEqual((await reply('new-transport')).result,{accepted:true});
 assert.equal((await reply('different-tab')).error.code,'APPROVAL_OUTCOME_UNKNOWN');
 assert.equal(submissions,1);
 call('invalid','opaque-validation');
 assert.deepEqual((await reply('invalid')).error,{code:'PERMISSION_DENIED',message:'超出授权范围'});
 call('corrected','opaque-validation','decline');
 assert.equal((await reply('corrected')).result.accepted,true);
 call('timeout','opaque-timeout');
 assert.deepEqual((await reply('timeout')).error,{code:'TIMEOUT',message:'原生请求超时',uncertain:true});
 call('again','opaque-timeout');
 assert.equal((await reply('again')).error.uncertain,true);
 assert.equal(submissions,4);
 call('unknown','opaque-missing');
 assert.equal((await reply('unknown')).error.uncertain,true);
 call('unknown-again','opaque-missing');
 assert.equal((await reply('unknown-again')).error.code,'APPROVAL_OUTCOME_UNKNOWN');
 assert.equal(submissions,5);
 const read=(id,method)=>ws.send(JSON.stringify({type:'call',id,requestId:'stable-'+method,method,params:{},clientId:'browser'}));
 for(const method of ['pending','bootstrap']){
  read('before-'+method,method);
  assert.equal((await reply('before-'+method)).result.connectionEpoch,'first');
 }
 call('switch','opaque-switch');
 while(!release)await new Promise(resolve=>setTimeout(resolve,5));
 epoch='second';
 publish({reset:true,events:[],cursor:1,connectionEpoch:epoch});
 assert.equal((await wait(msg=>msg.type==='reset')).connectionEpoch,'second');
 release({accepted:true});
 assert.equal((await reply('switch')).error.code,'APPROVAL_OUTCOME_UNKNOWN');
 assert.equal(submissions,6);
 for(const method of ['pending','bootstrap']){
  read('after-'+method,method);
  assert.equal((await reply('after-'+method)).result.connectionEpoch,'second');
 }
});
