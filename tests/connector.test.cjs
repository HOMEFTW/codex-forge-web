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
