export async function readPluginDocument(call,panel,signal){
 const {size,sha256,mime}=panel.resource||{};
 if(!Number.isSafeInteger(size)||size<1||size>8*1024*1024||mime!=='text/html')throw Error('插件页面资源无效');
 const bytes=new Uint8Array(size);let offset=0;
 while(offset<size){
  signal?.throwIfAborted();
  const chunk=await call('plugins',{action:'resource',handle:panel.handle,offset});signal?.throwIfAborted();
  const data=Uint8Array.from(atob(chunk.data),c=>c.charCodeAt(0));
  if(chunk.size!==size||chunk.sha256!==sha256||chunk.offset!==offset||chunk.nextOffset!==offset+data.length||!data.length||chunk.nextOffset>size)throw Error('插件资源已变化，请重新打开');
  bytes.set(data,offset);offset=chunk.nextOffset;
 }
 const actual=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
 if(actual!==sha256)throw Error('插件页面校验失败，请重新打开');
 return new TextDecoder().decode(bytes);
}
