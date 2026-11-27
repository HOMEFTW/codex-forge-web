'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),readline=require('node:readline'),crypto=require('node:crypto');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createRelay,passwordRecord}=require('../relay/server.cjs');
const {createConnector}=require('../plugin/backend.cjs');
const hostRoot=path.resolve(__dirname,'../../codex-forge');
const {RemoteChat}=require(path.join(hostRoot,'runtime/remote-chat.cjs'));
const {createNativeConnection}=require(path.join(hostRoot,'tests/fixtures/remote-chat-host.cjs'));
async function createHarness({executable,port=0,retain=false,hold=false}={}){
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'forge-web-native-'));
 const requests=[],notifications=[],wireCalls=[];let sequence=0,stderr='',child,connector,relay,service;
 const waiting=new Map(),held=[];let holding=hold;
 const modelServer=http.createServer(async(req,res)=>{
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   if(!req.url.endsWith('/responses')){res.writeHead(404);res.end('{}');return;}
   const input=JSON.parse(Buffer.concat(chunks));requests.push(input);
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
   const emit=(type,value)=>res.write(`event: ${type}\ndata: ${JSON.stringify({type,...value})}\n\n`);
   const id='msg-'+crypto.randomUUID();
   const text='已收到你的消息。\n\n这是通过 **网页 → 中转 → Forge API 6 → 本机 Codex** 返回的流式回复。\n\n```javascript\nconsole.log("连接成功");\n```\n\n| 项目 | 状态 |\n| --- | --- |\n| 历史会话 | 可读取 |\n| 模型与 Fast | 已传入本机 |';
   emit('response.created',{response:{id:'resp-'+id,status:'in_progress'}});
   emit('response.output_item.added',{output_index:0,item:{id,type:'message',role:'assistant',content:[],status:'in_progress'}});
   const done=()=>{if(res.destroyed)return;const item={id,type:'message',role:'assistant',content:[{type:'output_text',text,annotations:[]}],status:'completed'};emit('response.output_text.delta',{item_id:id,output_index:0,content_index:0,delta:text});emit('response.output_item.done',{output_index:0,item});emit('response.completed',{response:{id:'resp-'+id,object:'response',model:input.model,status:'completed',output:[item],usage:{input_tokens:30,output_tokens:60,total_tokens:90}}});res.end();};
   if(holding)held.push(done);else setTimeout(done,350);
 });
 await new Promise(resolve=>modelServer.listen(0,'127.0.0.1',resolve));
 const template=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/model-template.json'),'utf8'));
 const models=['gpt-6.2-sol','gpt-6.2-astra','gpt-6.1-terra'].map((slug,i)=>({...template,slug,display_name:slug.replace('gpt-','GPT-'),default_reasoning_level:i===2?'none':'medium',supported_reasoning_levels:[...(i===2?[{effort:'none',description:'直接回答'}]:[]),...template.supported_reasoning_levels],service_tiers:[{id:'priority',name:'Fast',description:'更快地响应'},{id:'ultrafast',name:'Ultrafast',description:'最高速度'}],additional_speed_tiers:['fast','ultrafast'],priority:i+1}));
 fs.writeFileSync(path.join(root,'models.json'),JSON.stringify({models}));
 fs.writeFileSync(path.join(root,'config.toml'),`model = "gpt-6.2-sol"\nmodel_provider = "fixture"\nmodel_reasoning_effort = "medium"\nmodel_catalog_json = ${JSON.stringify(path.join(root,'models.json'))}\napproval_policy = "never"\n[model_providers.fixture]\nname = "Local fixture"\nbase_url = "http://127.0.0.1:${modelServer.address().port}/v1"\nwire_api = "responses"\nrequires_openai_auth = false\n`);
 child=spawn(executable,['app-server','--listen','stdio://'],{cwd:root,env:{...process.env,CODEX_HOME:root},windowsHide:true,stdio:['pipe','pipe','pipe']});
 child.stderr.on('data',chunk=>{stderr+=chunk;});
 const request=(method,params)=>new Promise((resolve,reject)=>{const id=++sequence;wireCalls.push({method,params});const timer=setTimeout(()=>{waiting.delete(id);reject(Error('Native timeout '+method+' '+stderr.slice(-1000)));},25000);waiting.set(id,{resolve,reject,timer});child.stdin.write(JSON.stringify({id,method,params})+'\n');});
 const native=createNativeConnection({request});
 const deliver=native.connection.messageDelivery.sendMessage;
 native.connection.messageDelivery.sendMessage=message=>{deliver(message);if(message.type==='mcp-response')child.stdin.write(JSON.stringify(message.response||message.message)+'\n');};
 readline.createInterface({input:child.stdout}).on('line',line=>{
  let value;try{value=JSON.parse(line);}catch{return;}
  const pending=waiting.get(value.id);
  if(pending){clearTimeout(pending.timer);waiting.delete(value.id);value.error?pending.reject(Object.assign(Error(value.error.message),{code:value.error.code})):pending.resolve(value.result);}
  else if(value.method){if(value.id!==undefined)native.humanRequest(value);else{notifications.push(value);native.notify(value.method,value.params);}}
 });
 child.on('error',error=>{for(const p of waiting.values()){clearTimeout(p.timer);p.reject(error);}waiting.clear();});
 await request('initialize',{clientInfo:{name:'forge_web_integration',version:'0.8.0'},capabilities:{experimentalApi:true}});child.stdin.write(JSON.stringify({method:'initialized'})+'\n');
 service=new RemoteChat({defaultCwd:()=>root});service.bind(native.connection);
 // Port is reserved once so the origin used by cookie and WebSocket checks matches.
 if(!port){const reserve=http.createServer();reserve.listen(0,'127.0.0.1');await once(reserve,'listening');port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));}
 const origin=`http://127.0.0.1:${port}`,token=crypto.randomBytes(32).toString('hex');
 relay=createRelay({origin,deviceToken:token,...passwordRecord('local-test-only'),webRoot:path.resolve(__dirname,'../dist/web')});relay.server.listen(port,'127.0.0.1');await once(relay.server,'listening');
 connector=createConnector({request:(method,args,options)=>service.dispatch(method,args,options)},{connectionFile:path.join(root,'connection.json'),allowLocal:true});
 await connector.configure({url:origin,token});
 const until=Date.now()+8000;while(!connector.status().connected&&Date.now()<until)await new Promise(r=>setTimeout(r,30));
 if(!connector.status().connected)throw Error(JSON.stringify(connector.status()));
 const close=async()=>{
  await connector?.stop();service?.dispose();await relay?.close();for(const p of waiting.values()){clearTimeout(p.timer);p.reject(Error('Harness closed'));}waiting.clear();
  if(child.exitCode===null&&child.signalCode===null){const closed=once(child,'close'),timer=setTimeout(()=>child.kill(),3000);child.stdin.end();await closed;clearTimeout(timer);}
  modelServer.closeAllConnections();await new Promise(resolve=>modelServer.close(resolve));
  if(!retain)fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});
 };
 return{root,origin,requests,notifications,wireCalls,native,service,connector,relay,request,hold:()=>{holding=true;},release:()=>{holding=false;for(const done of held.splice(0))done();},close,stderr:()=>stderr};
}
module.exports={createHarness};
