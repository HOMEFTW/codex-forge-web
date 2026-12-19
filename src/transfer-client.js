import {references} from '../shared/file-references.cjs';
export const fileSize=bytes=>bytes<1024?`${bytes} B`:bytes<1024*1024?`${(bytes/1024).toFixed(1)} KB`:`${(bytes/1024/1024).toFixed(1)} MB`;
export function transferAttachment(file,image=false) {
 const reference=encodeURI(file.path.replaceAll('\\','/')).replaceAll('#','%23');
 return {name:file.name,transferId:file.id,input:image?{type:'localImage',path:file.path}:{type:'text',text:`本机文件：[${file.name.replace(/[\[\]\\]/g,'\\$&')}](<${reference}>)`,text_elements:[]}};
}
export function chatFiles(items) {
 const found=new Map();
 for(const item of items){if(!item.id||!item.turnId||item.optimistic)continue;
  for(const reference of references(item)){
   let file;try{file=decodeURIComponent(reference).replace(/^\/([a-z]:[\\/])/i,'$1').replace(/:\d+(?::\d+)?$/,'');}catch{continue;}
   if(!/^(?:[a-z]:[\\/]|\/(?!\/))/i.test(file)||/^[\\/]{2}/.test(file))continue;
   found.set(reference,{reference,item,name:file.split(/[\\/]/).at(-1)});
  }
 }
 return [...found.values()];
}
const check=signal=>{if(signal?.aborted)throw new DOMException('传输已取消','AbortError');};
function base64(bytes){let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text);}
export async function uploadFile(call,file,capability,{signal,onProgress=()=>{}}={}) {
 if(file.size>capability.maxBytes)throw Error('每个文件最大 64 MB');
 check(signal);let id,finished=false;
 try {
  const created=await call('transfer/create',{name:file.name,size:file.size});id=created.id;check(signal);
  const chunkBytes=Math.min(created.chunkBytes,capability.chunkBytes,256*1024);
  if(!Number.isSafeInteger(chunkBytes)||chunkBytes<=0)throw Error('文件传输配置无效');
  onProgress(0,file.size);
  for(let offset=0;offset<file.size;){
   check(signal);const bytes=new Uint8Array(await file.slice(offset,offset+chunkBytes).arrayBuffer());check(signal);
   const result=await call('transfer/write',{id,offset,data:base64(bytes)});check(signal);
   if(result.nextOffset!==offset+bytes.length)throw Error('文件传输位置不一致，请重新上传');
   offset=result.nextOffset;onProgress(offset,file.size);
  }
  check(signal);const result=await call('transfer/finish',{id});finished=true;return result;
 }finally{if(id&&!finished)await call('transfer/cancel',{id}).catch(()=>{});}
}
export async function downloadFile(call,method,params,{signal,onProgress=()=>{}}={}) {
 const chunks=[];let offset=0,result,size,name;
 do {
  check(signal);result=await call(method,{...params,offset});check(signal);
  if(size===undefined){size=result.size;name=result.name;}
  const bytes=Uint8Array.from(atob(result.data),c=>c.charCodeAt(0));
  if(!Number.isSafeInteger(size)||size<0||(method!=='files/read'&&size>64*1024*1024)||result.size!==size||result.name!==name||result.offset!==offset||result.nextOffset!==offset+bytes.length||result.nextOffset>size||(bytes.length===0&&offset<size))throw Error('文件内容已变化，请重新下载');
  chunks.push(bytes);offset=result.nextOffset;onProgress(offset,size);
 }while(offset<size);
 return {name,blob:new Blob(chunks,{type:'application/octet-stream'})};
}
export function saveDownload({name,blob}) {
 const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
