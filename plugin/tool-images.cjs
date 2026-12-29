'use strict';
const fs=require('node:fs'),path=require('node:path'),readline=require('node:readline');
const clipped=item=>item?.type==='mcpToolCall'&&item.server==='node_repl'&&item.tool==='js'&&
 Array.isArray(item.result?.content)&&item.result.content.some(p=>
  p?.type==='text'&&/chars truncated/.test(p.text)&&/image/i.test(p.text)||
  p?.type==='image'&&/chars truncated/.test(p.data));
const unavailable='这条工具记录中的图片已被截断，未找到对应的完整输出。';
const prefix='forge-tool-image:';

// The short MCP summary can splice two different images together. Resolve
// only the original exec output in this thread, turn and tool invocation.
async function indexImages(file,threadId,end){
 const index=new Map();
 const stream=fs.createReadStream(file,{encoding:'utf8',end});
 const lines=readline.createInterface({input:stream,crlfDelay:Infinity});
 let turn,call,item,owner,base;
 try{
  for await(const line of lines){
   if(!line.includes('"payload"'))continue;
   let row;try{row=JSON.parse(line);}catch{call=item=null;continue;}
   const p=row?.payload;
   if(!p)continue;
   if(row.type==='session_meta'){owner=p.id;base=owner===threadId?p.history_base:null;turn=call=item=null;continue;}
   if(owner!==threadId)continue;
   if(row.type==='turn_context'){turn=p.turn_id;call=item=null;continue;}
   if(row.type==='response_item'&&p.type==='custom_tool_call'){
    call=p.name==='exec'?p.call_id:null;item=null;continue;
   }
   if(row.type==='event_msg'&&p.type==='item_completed'&&p.item?.type==='McpToolCall'){
    item=call&&turn===p.turn_id&&p.thread_id===threadId&&p.item.server==='node_repl'&&p.item.tool==='js'?p.item.id:null;
    continue;
   }
   if(row.type!=='response_item'||p.type!=='custom_tool_call_output')continue;
   if(item&&call&&call===p.call_id&&Array.isArray(p.output)){
    const images=p.output.filter(b=>b?.type==='input_image'&&/^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z0-9+/]+=*$/i.test(b.image_url)).map(b=>b.image_url);
    if(images.length)index.set(turn+':'+item,images);
   }
   call=item=null;
  }
 }finally{lines.close();stream.destroy();}
 return {index,base};
}
// Reverting a thread creates a new segment. Only follow the same session's
// explicit base pointer, and never scan past the retained byte boundary.
async function previousSegment(file,threadId,base){
 const id=base?.thread_id,limit=base?.end_byte_offset;
 const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
 if(!uuid.test(threadId)||!uuid.test(id)||!Number.isSafeInteger(limit)||limit<=0)return;
 const root=path.resolve(file,'../../../..');
 if(path.basename(root)!=='sessions')return;
 const suffix=id===threadId?threadId:threadId+'_'+id;
 for await(const rel of fs.promises.glob('????/??/??/rollout-*-'+suffix+'.jsonl',{cwd:root})){
  const candidate=path.join(root,rel);
  if(await fs.promises.realpath(candidate)!==candidate)continue;
  return indexImages(candidate,threadId,limit-1);
 }
}
async function findImages(segment,file,threadId,key){
 const seen=new Set();
 while(segment){
  if(segment.index.has(key))return segment.index.get(key);
  if(!segment.base||seen.has(segment.base.thread_id))break;
  seen.add(segment.base.thread_id);
  segment.previous??=previousSegment(file,threadId,segment.base);
  segment=await segment.previous;
 }
}
function toolImages(forge){
 let cached;
 async function lookup(threadId){
  const {thread}=await forge.request('remoteChat.request',{method:'thread/read',params:{threadId,includeTurns:false}});
  const file=thread?.path;
  if(thread?.id!==threadId||!file||!path.isAbsolute(file)||!path.basename(file).startsWith('rollout-')||!path.basename(file).includes(threadId)||!file.endsWith('.jsonl'))throw Error(unavailable);
  const stat=await fs.promises.stat(file);
  const key=[file,stat.size,stat.mtimeMs].join(':');
  if(cached?.key!==key){
   const pending=indexImages(file,threadId).then(segment=>key=>findImages(segment,file,threadId,key));
   cached={key,pending};
   pending.catch(()=>{if(cached?.pending===pending)cached=null;});
  }
  return cached.pending;
 }
 return {
  async decorate(threadId,result){
   const affected=result.data?.filter(e=>clipped(e.item))||[];
   if(!affected.length)return result;
   const find=await lookup(threadId).catch(()=>null);
   for(const {turnId,item} of affected){
    const images=await find?.(turnId+':'+item.id).catch(()=>null);
    item.originalImageCount=images?.length||0;
   }
   return result;
  },
  async read({threadId,turnId,itemId,reference,offset=0}){
   if(!/^forge-tool-image:\d+$/.test(reference))throw Error('图片请求无效');
   const i=Number(reference.slice(prefix.length));
   if(!Number.isSafeInteger(i)||i<0||!Number.isSafeInteger(offset)||offset<0)throw Error('图片请求无效');
   const result=await forge.request('remoteChat.request',{method:'thread/items/read',params:{threadId,turnId,itemIds:[itemId]}});
   if(!result.data?.some(e=>e.turnId===turnId&&e.item?.id===itemId&&clipped(e.item)))throw Error(unavailable);
   const find=await lookup(threadId);
   const url=(await find(turnId+':'+itemId))?.[i];
   if(!url)throw Error(unavailable);
   const mime=url.slice(5,url.indexOf(';')),bytes=Buffer.from(url.slice(url.indexOf(',')+1),'base64');
   const chunk=bytes.subarray(offset,offset+256*1024);
   return {name:'tool-'+(i+1)+'.'+mime.slice(6),mime,size:bytes.length,offset,nextOffset:offset+chunk.length,data:chunk.toString('base64')};
  }
 };
}
module.exports={toolImages,prefix};
