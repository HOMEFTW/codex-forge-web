'use strict';
const fs=require('node:fs'),path=require('node:path');
function references(item) {
  const refs=[];
  for(const c of item.content||[])if(c.type==='localImage'&&c.path)refs.push(c.path);
  if(item.type==='imageView'&&item.path)refs.push(item.path);
  if(item.type==='imageGeneration'&&item.savedPath)refs.push(item.savedPath);
  const text=item.text||'';
  for(const match of text.matchAll(/\]\((?:<([^>]+)>|([^\s)]+))(?:\s+"[^"]*")?\)/g))refs.push(match[1]||match[2]);
  for(const match of text.matchAll(/\uE200visualize\uE202([^\uE201]+)\uE201/g)){
    try{const value=match[1].startsWith('{')?JSON.parse(match[1]):{path:match[1]};if(typeof value.path==='string'&&/\.html$/i.test(value.path))refs.push(value.path);}catch{}
  }
  for(const match of text.matchAll(/::(?:codex-inline-vis|codex-live-vis)\{[^\n}]*\bpath="((?:\\.|[^"\\])*)"/g)){
    try{const value=JSON.parse('"'+match[1]+'"');if(/\.html$/i.test(value))refs.push(value);}catch{}
  }
  for(const match of text.matchAll(/::code-comment\{([^\n}]*)\}/g)){
    const file=/\bfile="((?:\\.|[^"\\])*)"/.exec(match[1]),line=/\bstart="(\d+)"/.exec(match[1]);
    if(file)try{refs.push(JSON.parse('"'+file[1]+'"')+(line?':'+line[1]:''));}catch{}
  }
  return refs;
}
async function readAttachment(forge,params) {
  const {threadId,turnId,itemId,reference,offset=0}=params;
  if(!Number.isSafeInteger(offset)||offset<0||typeof reference!=='string')throw Error('附件请求无效');
  const result=await forge.request('remoteChat.request',{method:'thread/items/read',params:{threadId,turnId,itemIds:[itemId]}});
  const item=result.data?.find(x=>(x.item||x).id===itemId)?.item;
  if(!item||!references(item).includes(reference))throw Error('该文件未被这条聊天消息引用');
  let file;try{file=decodeURIComponent(reference).replace(/^\/([a-zA-Z]:[\\/])/,'$1').replace(/:\d+(?::\d+)?$/,'');}catch{throw Error('附件路径无效');}
  if(!path.isAbsolute(file)||/^[\\/]{2}/.test(file))throw Error('仅支持本机文件');
  const handle=await fs.promises.open(file,'r');
  try {
    const stat=await handle.stat();if(!stat.isFile()||stat.size>64*1024*1024)throw Error('此文件请在本机打开（网页支持 64 MB 内的文件）');
    const data=Buffer.alloc(Math.min(256*1024,Math.max(0,stat.size-offset)));
    const {bytesRead}=await handle.read(data,0,data.length,offset);
    const mime={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.svg':'image/svg+xml','.pdf':'application/pdf','.html':'text/html','.htm':'text/html','.wav':'audio/wav','.mp3':'audio/mpeg','.mp4':'video/mp4'}[path.extname(file).toLowerCase()]||'application/octet-stream';
    return {name:path.basename(file),mime,size:stat.size,offset,nextOffset:offset+bytesRead,data:data.subarray(0,bytesRead).toString('base64')};
  }finally{await handle.close();}
}
module.exports={readAttachment,references};
