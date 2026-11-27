const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{once}=require('node:events'),{WebSocket}=require('ws');
const {createHarness}=require('../tests/native-harness.cjs');
(async()=>{
const conf=JSON.parse(fs.readFileSync(path.join(__dirname,'../output/deployment/connection.local.json'),'utf8'));
const password=/访问口令：([^\r\n]+)/.exec(fs.readFileSync(path.join(__dirname,'../output/deployment/网页访问凭据.local.txt'),'utf8'))[1];
const h=await createHarness({executable:process.env.FORGE_NATIVE_CODEX});let ws;
try {
 await h.connector.configure(conf);const deadline=Date.now()+20000;while(!h.connector.status().connected&&Date.now()<deadline)await new Promise(r=>setTimeout(r,50));assert(h.connector.status().connected,'public connector failed: '+JSON.stringify(h.connector.status()));
 const login=await fetch(conf.url+'/api/login',{method:'POST',headers:{Origin:conf.url,'Content-Type':'application/json'},body:JSON.stringify({password})});assert.equal(login.status,200);
 assert.match(login.headers.get('set-cookie'),/Secure/);
 ws=new WebSocket(conf.url.replace('https','wss')+'/ws/browser',{headers:{Origin:conf.url,Cookie:login.headers.get('set-cookie')}});
 const pending=new Map(),events=[];ws.on('message',bytes=>{const m=JSON.parse(bytes);if(m.type==='reply'){const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}}else if(m.type==='event')events.push(m.event);});await once(ws,'open');
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=crypto.randomUUID();pending.set(id,{resolve,reject,timer:setTimeout(()=>reject(Error('timeout '+method)),20000)});ws.send(JSON.stringify({type:'call',id,method,params}));});
 assert.equal((await call('bootstrap')).apiVersion,6);assert((await call('model/list',{limit:100})).data.length);
 const created=await call('thread/start',{cwd:h.root,model:'gpt-6.2-astra'}),threadId=created.thread.id;
 const turn=await call('turn/start',{threadId,input:[{type:'text',text:'公网 HTTPS/WSS 原生联调验证'}],model:'gpt-6.2-astra',effort:'high',serviceTier:'priority',serviceTierForTurn:'priority'});
 const end=Date.now()+20000;while(!events.some(e=>e.method==='turn/completed'&&e.params.turn.id===turn.turn.id)&&Date.now()<end)await new Promise(r=>setTimeout(r,30));
 assert(events.some(e=>e.method==='item/agentMessage/delta'));
 const history=await call('thread/items/list',{threadId,turnId:turn.turn.id,limit:30,deferOutput:{commandExecution:true,mcpToolCall:true}});assert.match(JSON.stringify(history),/公网 HTTPS/);assert.match(JSON.stringify(history),/连接成功/);
 assert.equal(h.requests.at(-1).model,'gpt-6.2-astra');assert.equal(h.requests.at(-1).reasoning.effort,'high');assert.equal(h.requests.at(-1).service_tier,'priority');
 const logout=await fetch(conf.url+'/api/logout',{method:'POST',headers:{Origin:conf.url,Cookie:login.headers.get('set-cookie')}});assert.equal(logout.status,200);
 fs.writeFileSync(path.join(__dirname,'../output/public-verification.json'),JSON.stringify({time:new Date().toISOString(),origin:conf.url,passed:['https-login-secure-cookie','wss-device','wss-browser','api6-bootstrap','models','native-new-thread','native-stream','native-persisted-history','model-effort-fast','logout']},null,2));
 console.log('Public HTTPS/WSS → plugin → API6 → real native app-server: PASS (10 checks; local provider fixture, no paid requests).');
}finally{ws?.terminate();await h.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});

