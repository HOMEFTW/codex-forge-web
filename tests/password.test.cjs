'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {once}=require('node:events'),{WebSocket}=require('ws');
const {createRelay,passwordRecord}=require('../relay/server.cjs');

async function setup(t) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'forge-web-password-'));
 const passwordFile=path.join(root,'password.json'),origin='http://127.0.0.1',deviceToken=crypto.randomBytes(32).toString('hex');
 fs.writeFileSync(passwordFile,JSON.stringify(passwordRecord('original-password')));
 let relay,url;
 const start=async()=>{relay=createRelay({origin,deviceToken,passwordFile});relay.server.listen(0,'127.0.0.1');await once(relay.server,'listening');url='http://127.0.0.1:'+relay.server.address().port;};
 t.after(async()=>{await relay?.close();fs.rmSync(root,{recursive:true,force:true});});await start();
 const login=password=>fetch(url+'/api/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({password})});
 const change=(cookie,input,source=origin)=>fetch(url+'/api/password',{method:'POST',headers:{Origin:source,Cookie:cookie||'','Content-Type':'application/json'},body:JSON.stringify(input)});
 const session=async cookie=>(await (await fetch(url+'/api/session',{headers:{Cookie:cookie}})).json()).authenticated;
 const connect=async(route,headers)=>{const ws=new WebSocket(url.replace('http','ws')+route,{headers});await once(ws,'open');return ws;};
 return {root,passwordFile,login,change,session,connect,origin,deviceToken,get relay(){return relay},async restart(){await relay.close();await start();}};
}
test('password change authenticates, persists across restart, revokes browser sessions and keeps the device connected',async t=>{
 const f=await setup(t),old='original-password',next='自己的新口令-2026';
 const first=await f.login(old),cookie=first.headers.get('set-cookie'),other=(await f.login(old)).headers.get('set-cookie');
 const device=await f.connect('/ws/device',{Authorization:'Bearer '+f.deviceToken});
 const browser=await f.connect('/ws/browser',{Origin:f.origin,Cookie:cookie}),otherBrowser=await f.connect('/ws/browser',{Origin:f.origin,Cookie:other});
 assert.equal((await f.change('',{currentPassword:old,newPassword:next})).status,401);
 assert.equal((await f.change(cookie,{currentPassword:old,newPassword:next},'https://hostile.example')).status,403);
 assert.equal((await f.change(cookie,{currentPassword:'incorrect',newPassword:next})).status,401);
 for(const newPassword of ['short','x'.repeat(257),null])assert.equal((await f.change(cookie,{currentPassword:old,newPassword})).status,400);
 assert.equal(await f.session(cookie),true);
 const closed=Promise.all([once(browser,'close'),once(otherBrowser,'close')]);
 const result=await f.change(cookie,{currentPassword:old,newPassword:next});assert.equal(result.status,200);
 assert.match(result.headers.get('set-cookie'),/Max-Age=0/);await closed;
 assert.equal(await f.session(cookie),false);assert.equal(await f.session(other),false);
 assert.equal(device.readyState,WebSocket.OPEN);assert.equal(f.relay.status().online,true);
 assert.equal((await f.login(old)).status,401);assert.equal((await f.login(next)).status,200);
 const saved=JSON.parse(fs.readFileSync(f.passwordFile,'utf8'));assert.deepEqual(Object.keys(saved).sort(),['passwordHash','passwordSalt']);assert(!JSON.stringify(saved).includes(next));
 await f.restart();assert.equal((await f.login(old)).status,401);assert.equal((await f.login(next)).status,200);
});
test('failed password persistence preserves the current password and session',async t=>{
 const f=await setup(t),cookie=(await f.login('original-password')).headers.get('set-cookie');
 fs.renameSync(f.passwordFile,f.passwordFile+'.saved');fs.mkdirSync(f.passwordFile);
 const result=await f.change(cookie,{currentPassword:'original-password',newPassword:'replacement-password'});
 assert.equal(result.status,500);assert.equal(await f.session(cookie),true);
 assert.equal((await f.login('original-password')).status,200);assert.equal((await f.login('replacement-password')).status,401);
});

test('concurrent changes cannot reuse a session revoked by the first password change',async t=>{
 const f=await setup(t),cookie=(await f.login('original-password')).headers.get('set-cookie');
 const results=await Promise.all(['first-new-password','second-new-password'].map(newPassword=>f.change(cookie,{currentPassword:'original-password',newPassword})));
 assert.deepEqual(results.map(result=>result.status).sort(),[200,401]);
 const accepted=results.findIndex(result=>result.status===200);
 assert.equal((await f.login(['first-new-password','second-new-password'][accepted])).status,200);
 assert.equal((await f.login(['first-new-password','second-new-password'][1-accepted])).status,401);
});
