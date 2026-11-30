'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {once}=require('node:events');
const {createRelay,passwordRecord}=require('../../relay/server.cjs');
const hostRoot=path.resolve(__dirname,'../../../codex-forge');
const {PromptPredictionHost}=require(path.join(hostRoot,'runtime/prompt-prediction-host.cjs'));
const {RemoteChat}=require(path.join(hostRoot,'runtime/remote-chat.cjs'));
const {createNativeConnection}=require(path.join(hostRoot,'tests/fixtures/remote-chat-host.cjs'));
async function createPredictionRelay({port=0,bundled=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'forge-prediction-relay-')),token=crypto.randomBytes(32).toString('hex'),password='isolated-prediction-test';
 const origin='http://127.0.0.1'+(port?':'+port:''),samples=[],threads=['A','B'].map(id=>({id,name:'预测测试 '+id,cwd:root,status:{type:'idle'}}));
 let turn=0,modelRequests=0,enabled=true,paused=false;
 const source=id=>({thread:{id},model:'fixture',modelProvider:'fixture',serviceTier:null,initialTurnsPage:{data:[{id:'T'+turn,status:'completed',items:[{type:'userMessage',content:[{type:'text',text:'检查结果'}]},{type:'agentMessage',phase:'final_answer',text:'已完成检查。'}]}]}});
 const host=new PromptPredictionHost({states:new Map(),settings:()=>({enabled,prompt:'预测后续',maxChars:320,timeoutSeconds:30}),nativeStatus:()=>({paused,reason:paused?'原生预测优先':null}),available:()=>true,notify:()=>{},call:async(_state,_method,args)=>source(args.threadId),sample:options=>new Promise((resolve,reject)=>{
  const sample={resolve:text=>resolve(JSON.stringify({suggestion:text})),aborted:false};samples.push(sample);
  options.signal.addEventListener('abort',()=>{sample.aborted=true;reject(options.signal.reason);},{once:true});
 })});
 const native=createNativeConnection({request:async(method,params)=>{
  if(method==='config/read')return {config:{model:'fixture',cwd:root}};
  if(method==='model/list')return {data:[{id:'fixture',model:'fixture',displayName:'隔离模型',supportedReasoningEfforts:[{reasoningEffort:'medium'}]}]};
  if(method==='project/list')return {data:[]};
  if(method==='thread/list')return {data:threads};
  if(method==='thread/resume')return {thread:threads.find(t=>t.id===params.threadId),model:'fixture'};
  if(method==='thread/turns/list')return {data:turn?[{id:'T'+turn,status:'completed'}]:[]};
  if(['thread/items/list','thread/items/read'].includes(method))return {data:turn?[{turnId:'T'+turn,item:{id:'answer'+turn,type:'agentMessage',phase:'final_answer',text:'已完成检查。'}}]:[]};
  if(method==='turn/start'||method==='turn/steer'){modelRequests++;return {turn:{id:'sent',status:'completed'}};}
  throw Error('Unexpected method '+method);
 }});
 const service=new RemoteChat({defaultCwd:()=>root});service.bind(native.connection);service.setPredictionHost(host);
 const relay=createRelay({origin,deviceToken:token,...passwordRecord(password),webRoot:path.resolve(__dirname,'../../dist/web')});
 relay.server.listen(port,'127.0.0.1');await once(relay.server,'listening');const url='http://127.0.0.1:'+relay.server.address().port;
 const {createConnector}=require(bundled?'../../dist/plugin/backend.cjs':'../../plugin/backend.cjs');
 const connector=createConnector({request:(...args)=>service.dispatch(...args)},{connectionFile:path.join(root,'connection.json'),allowLocal:true});
 await connector.configure({url,token});
 const until=Date.now()+5000;while(!connector.status().connected&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,10));
 if(!connector.status().connected)throw Error('Connector did not connect');
 return {url,origin,password,host,service,connector,samples,modelRequests:()=>modelRequests,
  notify(method,params){native.notify(method,params);host.observeNotification(method,params);},
  complete(threadId='A'){turn++;for(const [method,status] of [['turn/started','inProgress'],['turn/completed','completed']]){const params={threadId,turn:{id:'T'+turn,status}};native.notify(method,params);host.observeNotification(method,params);}},
  policy(value){if('enabled'in value)enabled=value.enabled;if('paused'in value)paused=value.paused;host.nativeChanged();service.predictions.statusChanged();},
  async close(){await connector.stop();host.stop();service.dispose();await relay.close();fs.rmSync(root,{recursive:true,force:true});}
 };
}
module.exports={createPredictionRelay};
