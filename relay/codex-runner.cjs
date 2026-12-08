'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { WebSocket } = require('ws');
const { createTransfers, capability } = require('../plugin/transfers.cjs');
const {references}=require('../shared/file-references.cjs');
const uploadImageTypes={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif'};
const isInside=(dir,file)=>{const rel=path.relative(dir,file);return !!rel&&rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel);};

const reads = new Set(['model/list','thread/list','thread/turns/list','thread/items/list','thread/items/read']);
const threadChanges = new Set(['thread/name/set','thread/archive','thread/unarchive']);
const approvalMethods = ['item/commandExecution/requestApproval','item/fileChange/requestApproval','item/tool/requestUserInput','item/permissions/requestApproval'];
const decisions = ['accept','decline','cancel'];
const error = (code,message) => Object.assign(Error(message),{code});

function createRunner({binary,cwd,url,token,env=process.env}) {
  const root=fs.realpathSync(cwd);
  const uploads=path.join(root,'.forge-web-transfers');
  try{fs.mkdirSync(uploads,{mode:0o700});}catch(cause){if(cause.code!=='EEXIST')throw cause;}
  if(!fs.lstatSync(uploads).isDirectory()||fs.realpathSync(uploads)!==uploads)throw error('OUTSIDE_WORKSPACE','服务器上传目录必须是工作区内的普通目录');
  const transfers=createTransfers(uploads);
  let socket, retry, attempt=0, nextId=0, closed=false, configured=false, customModel;
  const pending=new Map(), approvals=new Map();
  const child=spawn(binary,['app-server','--listen','stdio://'],{cwd:root,env,windowsHide:true,stdio:['pipe','pipe','inherit']});
  const done=new Promise(resolve=>{
    child.once('close',(code,signal)=>resolve({code,signal}));
    child.once('error',cause=>resolve({cause}));
  });
  const write=message=>child.stdin.write(JSON.stringify(message)+'\n');
  child.stdin.on('error',()=>{});
  const request=(method,params)=>new Promise((resolve,reject)=>{
    if(closed||child.exitCode!==null||child.signalCode!==null) return reject(error('DEVICE_OFFLINE','服务器 Codex CLI 已断开'));
    const id=++nextId;
    const timer=setTimeout(()=>{pending.delete(id);reject(error('TIMEOUT','服务器 Codex CLI 请求超时'));},80000);
    timer.unref();
    pending.set(id,{resolve,reject,timer});write({id,method,params});
  });
  const send=(ws,message)=>{
    if(ws?.readyState!==WebSocket.OPEN)return;
    if(ws.bufferedAmount>8*1024*1024)ws.close(1013);
    else ws.send(JSON.stringify(message));
  };
  const event=(method,params)=>send(socket,{type:'event',event:{method,params}});
  const lines=createInterface({input:child.stdout});
  lines.on('line',line=>{
    let msg;try{msg=JSON.parse(line);}catch{return;}
    if(msg.method&&msg.id!==undefined){
      if(!approvalMethods.includes(msg.method)){
        write({id:msg.id,error:{code:-32601,message:'This request is unavailable in the server web client'}});
        return;
      }
      const id=crypto.randomUUID(),params=msg.params||{};
      const allowedDecisions=(params.availableDecisions||decisions).filter(value=>decisions.includes(value));
      const approval={id,method:msg.method,params,remoteApproval:{supported:true,allowedDecisions}};
      approvals.set(id,{nativeId:msg.id,approval});
      event('server/request',approval);
    }else if(msg.method){
      const params=msg.params||{};
      if(msg.method==='serverRequest/resolved'){
        for(const [id,entry] of approvals)if(entry.nativeId===params.requestId){approvals.delete(id);break;}
        event(msg.method,{threadId:params.threadId});
      }else if(/^(thread|turn|item)\//.test(msg.method))event(msg.method,params);
    }else if(pending.has(msg.id)){
      const entry=pending.get(msg.id);pending.delete(msg.id);clearTimeout(entry.timer);
      if(msg.error)entry.reject(error('CODEX_REQUEST_FAILED',msg.error.message||'Codex CLI 请求失败'));
      else entry.resolve(msg.result);
    }
  });
  function getCwd(value){
    if(!value)return root;
    const target=fs.realpathSync(path.resolve(root,value));
    const relative=path.relative(root,target);
    if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative)||!fs.statSync(target).isDirectory())
      throw error('OUTSIDE_WORKSPACE','请选择服务器工作区内的目录');
    return target;
  }
  function getLocalImage(value){
    if(typeof value!=='string'||!value)throw error('INVALID_INPUT','图片路径无效');
    const resolved=path.resolve(root,value);
    if(!isInside(uploads,resolved))throw error('OUTSIDE_WORKSPACE','图片必须先上传到服务器');
    const parts=path.relative(uploads,resolved).split(path.sep);
    if(parts.length!==3||parts[1]!=='files'||transfers.finish({id:parts[0]}).path!==resolved)
      throw error('INVALID_INPUT','图片必须是已上传的文件');
    const target=fs.realpathSync(resolved);
    if(target!==resolved)throw error('OUTSIDE_WORKSPACE','图片必须是上传目录内的普通文件');
    if(!Object.hasOwn(uploadImageTypes,path.extname(target).toLowerCase()))throw error('INVALID_INPUT','请选择 PNG、JPEG、WebP 或 GIF 图片');
    const stat=fs.statSync(target);
    if(!stat.isFile())throw error('INVALID_INPUT','图片路径必须是文件');
    if(stat.size>capability.maxBytes)throw error('INVALID_INPUT','图片不能超过 64 MB');
    return target;
  }
  async function readAttachment(p){
    const {threadId,turnId,itemId,reference,offset=0}=p;
    if(![threadId,turnId,itemId,reference].every(value=>typeof value==='string'&&value.length>0)||reference.length>4096||!Number.isSafeInteger(offset)||offset<0)
      throw error('INVALID_ATTACHMENT','附件参数无效');
    const history=await request('thread/items/read',{threadId,turnId,itemIds:[itemId]});
    const item=history.data?.find(entry=>entry.item.id===itemId)?.item;
    if(!item||!references(item).includes(reference))throw error('INVALID_ATTACHMENT','该文件未在指定聊天消息中引用');
    let candidate;
    try{candidate=decodeURIComponent(reference).replace(/:\d+(?::\d+)?$/,'');}catch{throw error('INVALID_ATTACHMENT','附件路径无效');}
    if(!path.isAbsolute(candidate))throw error('INVALID_ATTACHMENT','附件需要服务器绝对路径');
    const resolved=path.resolve(candidate);
    if(!isInside(uploads,resolved)&&!isInside(path.join(root,'output'),resolved))throw error('OUTSIDE_WORKSPACE','网页只提供上传文件和 output/ 中的交付文件');
    const segments=path.relative(root,resolved).split(path.sep);
    if(segments[0]==='.forge-web-transfers'&&(segments.length!==4||segments[2]!=='files'))throw error('INVALID_ATTACHMENT','附件路径无效');
    if(segments.slice(1).some(segment=>segment.startsWith('.')||/^cygenix-imagegen\.local\.json$/i.test(segment)))throw error('INVALID_ATTACHMENT','附件路径无效');
    if(fs.realpathSync(resolved)!==resolved||!fs.lstatSync(resolved).isFile())throw error('INVALID_ATTACHMENT','附件必须是普通文件');
    const fd=fs.openSync(resolved,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
    try{
      const stat=fs.fstatSync(fd);
      if(!stat.isFile()||stat.size>capability.maxBytes||offset>stat.size)throw error('INVALID_ATTACHMENT','附件不可读或超过 64 MB');
      const data=Buffer.alloc(Math.min(capability.chunkBytes,stat.size-offset));
      const length=fs.readSync(fd,data,0,data.length,offset);
      return {name:path.basename(resolved),size:stat.size,offset,nextOffset:offset+length,data:data.subarray(0,length).toString('base64'),mime:uploadImageTypes[path.extname(resolved).toLowerCase()]||'application/octet-stream'};
    }finally{fs.closeSync(fd);}
  }
  async function dispatch(method,p){
    if(method==='bootstrap'){
      const [account,{config}]=await Promise.all([request('account/read',{refreshToken:false}),request('config/read',{includeLayers:false,cwd:root})]);
      const {model,model_reasoning_effort:effort,service_tier:serviceTier}=config;
      customModel=config.model_provider==='forge_web_responses'?model:null;
      configured=customModel?!!env.FORGE_CODEX_PROVIDER_KEY:!!account.account||!account.requiresOpenaiAuth;
      return {connected:true,cli:true,configured,approvalMethods,fileTransfer:capability,defaults:{cwd:root,model,effort,serviceTier}};
    }
    if(method==='project/list')return {data:[]};
    if(method==='attachment/read')return readAttachment(p);
    if(method==='pending')return {requests:[...approvals.values()].map(x=>x.approval)};
    if(/^transfer\/(create|write|finish|cancel|list|read)$/.test(method))return transfers[method.slice(9)](p||{});
    if(method==='respond'){
      const entry=approvals.get(p.requestId),response=p.result||{};
      if(!entry||entry.approval.params.threadId!==p.threadId)throw error('APPROVAL_EXPIRED','此审批已失效');
      const {approval}=entry;
      let result;
      if(approval.method==='item/tool/requestUserInput')result={answers:response.answers||{}};
      else if(approval.method==='item/permissions/requestApproval')
        result={permissions:Object.keys(response.permissions||{}).length?approval.params.permissions:{},scope:'turn'};
      else{
        if(!approval.remoteApproval.allowedDecisions.includes(response.decision))throw error('INVALID_DECISION','当前审批不支持此选项');
        result={decision:response.decision};
      }
      write({id:entry.nativeId,result});approvals.delete(p.requestId);return {accepted:true};
    }
    if(reads.has(method)){
      if(method==='model/list'&&!configured)return {data:[]};
      if(method==='model/list'&&customModel){
        const response=await request(method,{...p,limit:100});
        const data=Array.isArray(response?.data)?response.data:[];
        if(data.length){
          return {...response,data:data.map(entry=>({...entry,isDefault:entry.model===customModel||entry.id===customModel})),nextCursor:null};
        }
        return {data:[{model:customModel,displayName:customModel,isDefault:true}],nextCursor:null};
      }
      return request(method,p);
    }
    const {threadId}=p;
    if(method==='thread/read')return request(method,{threadId,includeTurns:false});
    if(['thread/resume','thread/fork'].includes(method))return request(method,{threadId,excludeTurns:true});
    if(threadChanges.has(method))return request(method,{threadId,...(method==='thread/name/set'?{name:p.name}:{})});
    if(method==='turn/interrupt')return request(method,{threadId,turnId:p.turnId});
    if(['thread/start','turn/start','turn/steer'].includes(method)){
      if(!configured)throw error('MODEL_SETUP_REQUIRED','服务器尚未配置 Responses API');
      const {model,effort,serviceTier,collaborationMode,expectedTurnId}=p;
      if(method==='thread/start')return request(method,{cwd:getCwd(p.cwd),model,serviceTier});
      const input=(p.input||[]).map(item=>{
        if(item.type==='text')return {type:'text',text:item.text,text_elements:[]};
        if(item.type==='localImage')return {type:'localImage',path:getLocalImage(item.path)};
        throw error('UNSUPPORTED_INPUT','Codex CLI 网页目前支持文本和图片输入');
      });
      if(method==='turn/steer')return request(method,{threadId,input,expectedTurnId});
      const mode=collaborationMode?.mode;
      return request(method,{threadId,input,model,effort,serviceTier,
        ...(mode==='plan'||mode==='default'?{collaborationMode:{mode,settings:{model,reasoning_effort:effort,developer_instructions:null}}}:{})});
    }
    throw error('METHOD_NOT_FOUND','Codex CLI 不支持此网页操作');
  }
  function connect(){
    if(closed)return;
    const ws=new WebSocket(url,{headers:{Authorization:'Bearer '+token},handshakeTimeout:10000,maxPayload:2*1024*1024});
    socket=ws;
    ws.on('open',()=>{attempt=0;});
    ws.on('error',()=>{});
    ws.on('close',()=>{
      if(!closed){retry=setTimeout(connect,Math.min(15000,1000*2**Math.min(4,attempt++)));retry.unref();}
    });
    ws.on('message',async bytes=>{
      let msg;try{msg=JSON.parse(bytes.toString());}catch{ws.close(1007);return;}
      if(msg.type!=='call')return;
      try{send(ws,{type:'reply',id:msg.id,result:await dispatch(msg.method,msg.params||{})});}
      catch(cause){send(ws,{type:'reply',id:msg.id,error:{code:cause.code||'REQUEST_FAILED',message:String(cause.message).slice(0,1500)}});}
    });
  }
  function close(){
    if(closed)return;
    closed=true;clearTimeout(retry);socket?.terminate();lines.close();child.stdout.resume();child.stdin.end();
    transfers.stop();
    const kill=setTimeout(()=>child.kill(),3000);kill.unref();
    void done.then(()=>clearTimeout(kill));
    for(const entry of pending.values()){clearTimeout(entry.timer);entry.reject(error('DEVICE_OFFLINE','服务器 Codex CLI 已断开'));}
    pending.clear();
  }
  void done.then(close);
  const started=request('initialize',{clientInfo:{name:'forge_web_cli',title:'Forge Web Codex CLI',version:'0.1.0'},capabilities:{experimentalApi:true}})
    .then(async()=>{write({method:'initialized'});await dispatch('bootstrap',{});connect();})
    .catch(cause=>{close();throw cause;});
  started.catch(()=>{});
  return {started,done,close};
}
module.exports={createRunner};
if(require.main===module){
  const token=fs.readFileSync(path.join(process.env.CREDENTIALS_DIRECTORY,'relay-token'),'utf8').trim();
  const runner=createRunner({binary:process.env.FORGE_CODEX_BIN||'/opt/forge-web-codex/cli/node_modules/.bin/codex',cwd:process.cwd(),url:process.env.FORGE_CODEX_RELAY||'ws://127.0.0.1:8787/ws/device',token});
  let stopping=false;
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{stopping=true;runner.close();});
  runner.started.then(()=>console.log('Forge Web Codex CLI runner ready'),cause=>console.error('Codex CLI startup:',cause.message));
  runner.done.then(({code,signal,cause})=>{if(!stopping){console.error('Codex CLI exited:',cause?.code||signal||code);process.exitCode=1;}});
}
