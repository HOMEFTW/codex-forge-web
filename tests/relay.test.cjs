'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {once}=require('node:events'),crypto=require('node:crypto');
const {WebSocket}=require('ws');
const {createRelay,passwordRecord}=require('../relay/server.cjs');
async function setup(t,extra={}){
 const origin='http://127.0.0.1',deviceToken=crypto.randomBytes(32).toString('hex');
 const relay=createRelay({origin,deviceToken,...passwordRecord('correct-test-password'),webRoot:require('node:path').resolve(__dirname,'../dist/web'),...extra});
 relay.server.listen(0,'127.0.0.1');await once(relay.server,'listening');
 const url=`http://127.0.0.1:${relay.server.address().port}`;
 t.after(()=>relay.close());
 const login=async(password='correct-test-password',source=origin)=>fetch(url+'/api/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:source},body:JSON.stringify({password})});
 const connect=async(route,headers)=>{const ws=new WebSocket(url.replace('http','ws')+route,{headers});await once(ws,'open');return ws;};
 return{relay,url,origin,deviceToken,login,connect};
}
test('desktop and server isolate calls, replies and events; desktop loss never reroutes work', {timeout:5000},async t=>{
 const serverDeviceToken=crypto.randomBytes(32).toString('hex'),f=await setup(t,{serverDeviceToken});
 const cookie=(await f.login()).headers.get('set-cookie'),headers={Cookie:cookie,Origin:f.origin};
 const base=f.url.replace('http','ws');
 assert.equal(await rejectUpgrade(base+'/ws/browser?runtime=server',{Origin:f.origin}),401);
 assert.equal(await rejectUpgrade(base+'/ws/browser?runtime=unknown',headers),400);
 const track=async(route,headers)=>{const ws=new WebSocket(base+route,{headers}),read=messages(ws);await once(ws,'open');return [ws,read];};
 const [desktop,d]=await track('/ws/device',{Authorization:'Bearer '+f.deviceToken});
 assert.equal(await rejectUpgrade(base+'/ws/device',{Authorization:'Bearer '+serverDeviceToken,'X-Forwarded-Proto':'https'}),401);
 const [server,s]=await track('/ws/device',{Authorization:'Bearer '+serverDeviceToken});
 const [a,aNext]=await track('/ws/browser',headers),[b,bNext]=await track('/ws/browser?runtime=server',headers);
 const next=async(fn,type)=>{let v;do{v=await fn();}while(v.type!==type);return v;};
 assert.equal((await next(aNext,'status')).runtime,'desktop');
 assert.deepEqual(await next(bNext,'status'),{type:'status',online:true,runtime:'server',runtimes:{desktop:true,server:true}});
 a.send(JSON.stringify({type:'call',id:'a',method:'turn/start'}));
 b.send(JSON.stringify({type:'call',id:'b',method:'thread/list'}));
 const dc=await next(d,'call'),sc=await next(s,'call');
 assert.equal(dc.method,'turn/start');assert.equal(sc.method,'thread/list');
 desktop.send(JSON.stringify({type:'reply',id:sc.id,result:'wrong'}));
 desktop.send(JSON.stringify({type:'event',event:{method:'desktop-only'}}));
 server.send(JSON.stringify({type:'event',event:{method:'server-only'}}));
 server.send(JSON.stringify({type:'reply',id:sc.id,result:'server'}));
 assert.equal((await aNext()).event.method,'desktop-only');assert.equal((await bNext()).event.method,'server-only');
 assert.deepEqual(await bNext(),{type:'reply',id:'b',result:'server'});
 desktop.terminate();
 assert.equal((await next(aNext,'reply')).error.code,'DEVICE_OFFLINE');
 assert.deepEqual(await next(bNext,'status'),{type:'status',online:true,runtime:'server',runtimes:{desktop:false,server:true}});
 b.send(JSON.stringify({type:'call',id:'still-online',method:'thread/list'}));
 const again=await next(s,'call');
 server.send(JSON.stringify({type:'reply',id:again.id,result:'still-online'}));
 assert.equal((await next(bNext,'reply')).result,'still-online');
});
function messages(ws){const queue=[],wait=[];ws.on('message',v=>{const value=JSON.parse(v);if(wait.length)wait.shift()(value);else queue.push(value);});return()=>queue.length?Promise.resolve(queue.shift()):new Promise(resolve=>wait.push(resolve));}
test('interactive preview has its own opaque sandbox while the chat keeps strict script and frame protections',async t=>{
 const f=await setup(t),main=await fetch(f.url+'/'),preview=await fetch(f.url+'/render.html');
 assert.equal(preview.status,200);assert.match(main.headers.get('content-security-policy'),/script-src 'self';/);assert.equal(main.headers.get('x-frame-options'),'DENY');
 const policy=preview.headers.get('content-security-policy');assert.match(policy,/sandbox allow-scripts;/);assert.doesNotMatch(policy,/allow-same-origin|allow-top-navigation|allow-forms/);assert.match(policy,/connect-src 'none'/);assert.match(policy,/frame-src 'none'/);assert.match(policy,/form-action 'none'/);assert.match(policy,/frame-ancestors 'self'/);
 const cached=await fetch(f.url+'/render.html',{headers:{'If-None-Match':preview.headers.get('etag')}});assert.equal(cached.status,304);assert.equal(await cached.text(),'');
});

test('registered plugins have a separate opaque frame with form events and modals but no network or form navigation',async t=>{
 const f=await setup(t),response=await fetch(f.url+'/plugin-frame.html');assert.equal(response.status,200);
 const csp=response.headers.get('content-security-policy');assert.match(csp,/sandbox allow-scripts allow-forms allow-modals/);assert.doesNotMatch(csp,/allow-same-origin|allow-top-navigation|https:/);assert.match(csp,/form-action 'none'/);assert.match(csp,/connect-src 'none'/);assert.match(csp,/frame-src 'none'/);
 assert.equal(response.headers.get('x-frame-options'),null);
 assert.equal((await fetch(f.url+'/plugin-frame.js')).status,200);
});
async function rejectUpgrade(url,headers){return new Promise(resolve=>{const ws=new WebSocket(url,{headers});ws.on('unexpected-response',(_,res)=>{resolve(res.statusCode);ws.terminate();});ws.on('error',()=>{});});}
test('login requires correct origin and password; sessions use HttpOnly and logout revokes them',async t=>{
 const f=await setup(t);
 assert.equal((await f.login('wrong')).status,401);assert.equal((await f.login(undefined,'https://hostile.example')).status,403);
 const ok=await f.login();assert.equal(ok.status,200);const cookie=ok.headers.get('set-cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);
 assert.equal((await (await fetch(f.url+'/api/session',{headers:{Cookie:cookie}})).json()).authenticated,true);
 const wsUrl=f.url.replace('http','ws')+'/ws/browser';
 assert.equal(await rejectUpgrade(wsUrl,{Origin:f.origin}),401);
 assert.equal(await rejectUpgrade(wsUrl,{Origin:'https://hostile.example',Cookie:cookie}),401);
 await fetch(f.url+'/api/logout',{method:'POST',headers:{Origin:f.origin,Cookie:cookie}});
 assert.equal(await rejectUpgrade(wsUrl,{Origin:f.origin,Cookie:cookie}),401);
});
test('locking via logout closes the browser session while the device and other logins stay connected',async t=>{
 const f=await setup(t),cookie=(await f.login()).headers.get('set-cookie'),otherCookie=(await f.login()).headers.get('set-cookie');
 const device=await f.connect('/ws/device',{Authorization:'Bearer '+f.deviceToken});
 const browser=await f.connect('/ws/browser',{Origin:f.origin,Cookie:cookie});
 const otherBrowser=await f.connect('/ws/browser',{Origin:f.origin,Cookie:otherCookie});
 const closed=once(browser,'close');
 const result=await fetch(f.url+'/api/logout',{method:'POST',headers:{Origin:f.origin,Cookie:cookie}});
 assert.equal(result.status,200);assert.match(result.headers.get('set-cookie'),/Max-Age=0/);await closed;
 assert.equal((await (await fetch(f.url+'/api/session',{headers:{Cookie:cookie}})).json()).authenticated,false);
 assert.equal(device.readyState,WebSocket.OPEN);assert.equal(otherBrowser.readyState,WebSocket.OPEN);
 assert.equal(await rejectUpgrade(f.url.replace('http','ws')+'/ws/browser',{Origin:f.origin,Cookie:cookie}),401);
 assert.equal((await f.login('wrong-unlock-password')).status,401);
 assert.equal((await f.login()).status,200);
});

test('device needs its own token; browser responses remain correlated across concurrent clients',async t=>{
 const f=await setup(t),base=f.url.replace('http','ws');
 assert.equal(await rejectUpgrade(base+'/ws/device',{Authorization:'Bearer invalid'}),401);
 assert.equal(await rejectUpgrade(base+'/ws/device',{Authorization:'Bearer '+f.deviceToken,Origin:f.origin}),401);
 const device=await f.connect('/ws/device',{Authorization:'Bearer '+f.deviceToken}),nextDevice=messages(device);
 const cookie=(await f.login()).headers.get('set-cookie');
 const a=await f.connect('/ws/browser',{Origin:f.origin,Cookie:cookie}),nextA=messages(a);
 const b=await f.connect('/ws/browser',{Origin:f.origin,Cookie:cookie}),nextB=messages(b);
 a.send(JSON.stringify({type:'call',id:'a1',method:'thread/list'}));b.send(JSON.stringify({type:'call',id:'b1',method:'model/list'}));
 let first=await nextDevice();if(first.type==='ready')first=await nextDevice();const second=await nextDevice();
 assert.notEqual(first.id,second.id);
 device.send(JSON.stringify({type:'reply',id:second.id,result:{method:second.method}}));device.send(JSON.stringify({type:'reply',id:first.id,result:{method:first.method}}));
 let ar=await nextA();if(ar.type==='status')ar=await nextA();let br=await nextB();if(br.type==='status')br=await nextB();
 assert.deepEqual(ar,{type:'reply',id:'a1',result:{method:'thread/list'}});assert.deepEqual(br,{type:'reply',id:'b1',result:{method:'model/list'}});
 device.send(JSON.stringify({type:'event',event:{sequence:1,method:'turn/completed',params:{threadId:'t'}}}));assert.equal((await nextA()).event.sequence,1);assert.equal((await nextB()).event.sequence,1);
});
test('disconnect reports uncertain delivery and disables sends instead of replaying mutations',async t=>{
 const f=await setup(t);const device=await f.connect('/ws/device',{Authorization:'Bearer '+f.deviceToken});const cookie=(await f.login()).headers.get('set-cookie');
 const browser=await f.connect('/ws/browser',{Origin:f.origin,Cookie:cookie}),next=messages(browser);
 browser.send(JSON.stringify({type:'call',id:'send-once',method:'turn/start'}));
 await new Promise(resolve=>setTimeout(resolve,20));device.terminate();
 let reply;for(let i=0;i<3;i++){const value=await next();if(value.type==='reply'){reply=value;break;}}
 assert.equal(reply.error.code,'DEVICE_OFFLINE');
 browser.send(JSON.stringify({type:'call',id:'offline',method:'thread/list'}));let value;do{value=await next();}while(value.type!=='reply');assert.equal(value.error.code,'DEVICE_OFFLINE');
});

test('prediction browser identity is assigned by relay, isolated across tabs, and released on disconnect',{timeout:5000},async t=>{
 const f=await setup(t),device=await f.connect('/ws/device',{Authorization:'Bearer '+f.deviceToken}),next=messages(device);
 const cookie=(await f.login()).headers.get('set-cookie');
 const a=await f.connect('/ws/browser',{Origin:f.origin,Cookie:cookie}),b=await f.connect('/ws/browser',{Origin:f.origin,Cookie:cookie});
 a.send(JSON.stringify({type:'call',id:'same-id',clientId:'spoofed',requestId:'spoofed',method:'prediction',params:{action:'status'}}));
 b.send(JSON.stringify({type:'call',id:'same-id',method:'prediction',params:{action:'status'}}));
 let first=await next();if(first.type==='ready')first=await next();const second=await next();
 assert.match(first.clientId,/^[a-f0-9-]{36}$/);assert.notEqual(first.clientId,second.clientId);assert.notEqual(first.requestId,second.requestId);
 const nextA=messages(a);let receivedByB=false;b.on('message',v=>{if(JSON.parse(v).type==='event')receivedByB=true;});
 device.send(JSON.stringify({type:'event',clientId:first.clientId,event:{method:'prediction/updated',params:{text:'draft only'}}}));
 assert.equal((await nextA()).event.params.text,'draft only');
 const closed=once(a,'close');a.close();await closed;
 assert.deepEqual(await next(),{type:'browser/closed',clientId:first.clientId});
 assert.equal(receivedByB,false);
});
