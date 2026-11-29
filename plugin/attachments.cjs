'use strict';
const fs=require('node:fs'),path=require('node:path');
const {references}=require('../shared/file-references.cjs');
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
