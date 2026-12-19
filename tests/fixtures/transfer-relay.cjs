'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {once}=require('node:events');
const {createRelay,passwordRecord}=require('../../relay/server.cjs');
async function createTransferRelay({port=0,bundled=false}={}) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'forge-transfer-relay-')),token=crypto.randomBytes(32).toString('hex'),password='isolated-transfer-test';
 const origin='http://127.0.0.1'+(port?':'+port:''),thread={id:'transfer-thread',name:'文件传输测试',cwd:root,status:{type:'idle'}};
 const reference=path.join(root,'聊天结果.txt');fs.writeFileSync(reference,'文件传输测试：聊天引用下载。\n');
 const item={id:'file-item',type:'agentMessage',text:`测试结果：[聊天结果.txt](<${reference}>)`};let modelRequests=0;
 const request=async(method,args,{signal}={})=>{
  if(method==='remoteChat.bootstrap')return {apiVersion:6,localTrash:true,connected:true,connectionEpoch:'transfer-test',cursor:0,approvalStatus:{state:'ready'},defaults:{model:'fixture',effort:'medium',cwd:root}};
  if(method==='remoteChat.events')return new Promise((resolve,reject)=>{if(signal.aborted)reject(Error('closed'));else signal.addEventListener('abort',()=>reject(Error('closed')),{once:true});});
  if(method==='remoteChat.pending')return {requests:[]};
  if(method!=='remoteChat.request')throw Error('Unexpected host method '+method);
  const {method:native}=args;
  if(native==='model/list')return {data:[{id:'fixture',model:'fixture',displayName:'隔离模型',supportedReasoningEfforts:[{reasoningEffort:'medium'}]}]};
  if(native==='project/list')return {data:[]};
  if(native==='thread/list')return {data:[thread]};
  if(native==='thread/resume')return {thread,model:'fixture'};
  if(native==='thread/turns/list')return {data:[{id:'transfer-turn',status:'completed'}]};
  if(['thread/items/list','thread/items/read'].includes(native))return {data:[{turnId:'transfer-turn',item}]};
  if(native==='turn/start'||native==='turn/steer')modelRequests++;
  throw Error('Unexpected model operation '+native);
 };
 const relay=createRelay({origin,deviceToken:token,...passwordRecord(password),webRoot:path.resolve(__dirname,'../../dist/web')});
 relay.server.listen(port,'127.0.0.1');await once(relay.server,'listening');
 const url='http://127.0.0.1:'+relay.server.address().port;
 const {createConnector}=require(bundled?'../../dist/plugin/backend.cjs':'../../plugin/backend.cjs');
 const connector=createConnector({request},{connectionFile:path.join(root,'connection.json'),allowLocal:true});
 await connector.configure({url,token});
 const until=Date.now()+5000;while(!connector.status().connected&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,10));
 if(!connector.status().connected)throw Error('Connector did not connect');
 return {root,origin,url,password,connector,reference,modelRequests:()=>modelRequests,async close(){await connector.stop();await relay.close();fs.rmSync(root,{recursive:true,force:true});}};
}
module.exports={createTransferRelay};
