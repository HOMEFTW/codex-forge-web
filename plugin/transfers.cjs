'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const MAX_BYTES=64*1024*1024,CHUNK_BYTES=256*1024,EXPIRES_MS=15*60*1000;
const capability={version:1,maxBytes:MAX_BYTES,chunkBytes:CHUNK_BYTES};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function recoverIncomplete(root) {
  let entries;try{entries=fs.readdirSync(root,{withFileTypes:true});}catch(error){if(error.code==='ENOENT')return;throw error;}
  // Windows may terminate the worker without onDispose. Remove only our exact
  // unfinished layout; completed records, links and unknown contents stay intact.
  for(const entry of entries){
    if(!UUID.test(entry.name)||!entry.isDirectory())continue;
    const dir=path.join(root,entry.name),part=path.join(dir,'upload.part'),files=path.join(dir,'files');
    try{
      const names=fs.readdirSync(dir).sort();
      if(names.length!==2||names[0]!=='files'||names[1]!=='upload.part'||!fs.lstatSync(part).isFile()||!fs.lstatSync(files).isDirectory()||fs.readdirSync(files).length)continue;
      fs.unlinkSync(part);fs.rmdirSync(files);fs.rmdirSync(dir);
    }catch(error){if(!['ENOENT','ENOTEMPTY'].includes(error.code))throw error;}
  }
}
function validName(name) {
  return typeof name==='string'&&name.length>0&&name.length<=180&&!/[<>:"/\\|?*\x00-\x1f]/.test(name)&&!/[. ]$/.test(name)&&!/^\s|^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)&&name!=='.'&&name!=='..';
}
function createTransfers(root) {
  recoverIncomplete(root);
  const pending=new Map();let timer;
  const directory=id=>{if(typeof id!=='string'||!UUID.test(id))throw Error('文件编号无效');return path.join(root,id);};
  function cancel({id}) {
    directory(id);const item=pending.get(id);
    if(item){fs.closeSync(item.fd);pending.delete(id);fs.rmSync(directory(id),{recursive:true,force:true});}
    if(!pending.size){clearInterval(timer);timer=null;}
    return {cancelled:!!item};
  }
  function metadata(id) {
    const dir=directory(id);let item;
    try{
      const record=path.join(dir,'metadata.json');
      if(!fs.lstatSync(dir).isDirectory()||!fs.lstatSync(path.join(dir,'files')).isDirectory()||!fs.lstatSync(record).isFile())throw Error();
      item=JSON.parse(fs.readFileSync(record,'utf8'));
    }catch{throw Error('文件不存在或尚未上传完成');}
    if(item.id!==id||!validName(item.name)||!Number.isSafeInteger(item.size)||item.size<0||item.size>MAX_BYTES)throw Error('文件记录无效');
    return {...item,path:path.join(dir,'files',item.name)};
  }
  function create({name,size}) {
    if(!validName(name))throw Error('文件名无效，请去掉路径、特殊符号或结尾的空格和点');
    if(!Number.isSafeInteger(size)||size<0||size>MAX_BYTES)throw Error('每个文件最大 64 MB');
    if(pending.size>=8)throw Error('同时上传的文件过多，请等待当前传输完成');
    const id=crypto.randomUUID(),dir=directory(id);
    fs.mkdirSync(path.join(dir,'files'),{recursive:true,mode:0o700});
    const fd=fs.openSync(path.join(dir,'upload.part'),'wx',0o600);
    pending.set(id,{id,name,size,fd,offset:0,updated:Date.now(),hash:crypto.createHash('sha256')});
    if(!timer){timer=setInterval(()=>{for(const [key,item] of pending)if(Date.now()-item.updated>EXPIRES_MS)cancel({id:key});},60000);timer.unref?.();}
    return {id,chunkBytes:CHUNK_BYTES};
  }
  function write({id,offset,data}) {
    directory(id);const item=pending.get(id);if(!item)throw Error('上传已取消或过期，请重新选择文件');
    if(!Number.isSafeInteger(offset)||offset!==item.offset)throw Error('文件分块位置不一致，请重新上传');
    if(typeof data!=='string'||!data.length||data.length%4||data.length>4*Math.ceil(CHUNK_BYTES/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('文件分块无效');
    const bytes=Buffer.from(data,'base64');
    if(bytes.toString('base64')!==data)throw Error('文件分块无效');
    if(bytes.length>CHUNK_BYTES||offset+bytes.length>item.size)throw Error('文件分块超过声明大小');
    let written=0;while(written<bytes.length)written+=fs.writeSync(item.fd,bytes,written,bytes.length-written,offset+written);
    item.hash.update(bytes);item.offset+=bytes.length;item.updated=Date.now();
    return {nextOffset:item.offset};
  }
  function finish({id}) {
    directory(id);const item=pending.get(id);if(!item)return metadata(id);
    if(item.offset!==item.size)throw Error('文件尚未上传完整');
    const dir=directory(id),record={id,name:item.name,size:item.size,createdAt:Date.now(),sha256:item.hash.digest('hex')};
    fs.closeSync(item.fd);pending.delete(id);if(!pending.size){clearInterval(timer);timer=null;}
    try{
      fs.renameSync(path.join(dir,'upload.part'),path.join(dir,'files',item.name));
      fs.writeFileSync(path.join(dir,'metadata.json'),JSON.stringify(record),{flag:'wx',mode:0o600});
    }catch(error){fs.rmSync(dir,{recursive:true,force:true});throw error;}
    return {...record,path:path.join(dir,'files',item.name)};
  }
  function list({cursor=0}={}) {
    if(!Number.isSafeInteger(cursor)||cursor<0)throw Error('列表位置无效');
    const files=[];let entries;try{entries=fs.readdirSync(root);}catch(error){if(error.code==='ENOENT')return {files:[],nextCursor:null};throw error;}
    for(const id of entries){try{files.push(metadata(id));}catch{}}
    files.sort((a,b)=>b.createdAt-a.createdAt||a.id.localeCompare(b.id));
    return {files:files.slice(cursor,cursor+50),nextCursor:cursor+50<files.length?cursor+50:null};
  }
  function read({id,offset=0}) {
    const item=metadata(id);
    if(!Number.isSafeInteger(offset)||offset<0||offset>item.size)throw Error('文件读取位置无效');
    const stat=fs.lstatSync(item.path);if(!stat.isFile()||stat.size!==item.size)throw Error('本机文件已变化，请从聊天中的最新链接下载');
    const fd=fs.openSync(item.path,'r');
    try{
      const data=Buffer.alloc(Math.min(CHUNK_BYTES,item.size-offset));
      const length=fs.readSync(fd,data,0,data.length,offset);
      return {name:item.name,size:item.size,offset,nextOffset:offset+length,data:data.subarray(0,length).toString('base64')};
    }finally{fs.closeSync(fd);}
  }
  return {create,write,finish,cancel,list,read,stop(){for(const id of pending.keys())cancel({id});}};
}
module.exports={createTransfers,capability};
