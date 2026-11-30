const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{once}=require('node:events'),{WebSocket}=require('ws');
const {createScreenshotRelay}=require('./fixtures/screenshot-relay.cjs');
test('explicit screenshots cross authenticated relay and real worker, preserve JPEG and do not broadcast',{timeout:15000},async t=>{
 const h=await createScreenshotRelay(),clients=[];t.after(async()=>{for(const c of clients)c.ws.terminate();await h.close();});
 const login=await fetch(h.url+'/api/login',{method:'POST',headers:{Origin:h.origin,'Content-Type':'application/json'},body:JSON.stringify({password:h.password})});assert.equal(login.status,200);
 async function client(){const pending=new Map(),events=[],ws=new WebSocket(h.url.replace('http:','ws:')+'/ws/browser',{headers:{Origin:h.origin,Cookie:login.headers.get('set-cookie')}});ws.on('message',bytes=>{const m=JSON.parse(bytes);if(m.type==='event')events.push(m.event);if(m.type==='reply'){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}}});await once(ws,'open');const c={ws,events,call:(method,params={})=>new Promise((resolve,reject)=>{const id=crypto.randomUUID();pending.set(id,{resolve,reject});ws.send(JSON.stringify({type:'call',id,method,params}));})};clients.push(c);return c;}
 const a=await client(),b=await client();assert.equal((await a.call('bootstrap')).desktopScreenshot.state,'ready');assert.equal(h.captures.length,0);
 for(const params of [{},{userConfirmed:false},{userConfirmed:true,path:'private'}])await assert.rejects(a.call('screenshot',params));assert.equal(h.captures.length,0);
 const result=await a.call('screenshot',{userConfirmed:true});assert.equal(result.width,960);assert.equal(result.height,540);assert.equal(h.captures.length,1);assert.deepEqual(Buffer.from(result.data,'base64'),h.bytes);
 assert(!JSON.stringify(b.events).includes(result.data));const {screenshotImage}=await import('../src/screenshot.js');assert.equal(screenshotImage(result).blob.size,h.bytes.length);
 await b.call('bootstrap');assert.equal(h.captures.length,1);assert.equal(h.samples.length,0);
});
