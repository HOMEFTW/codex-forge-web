'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const execFile=require('node:util').promisify(require('node:child_process').execFile);
const {validName,capability:{chunkBytes}}=require('./transfers.cjs');
const windows=process.platform==='win32';
const localCapability={version:1,chunkBytes,maxBytes:Number.MAX_SAFE_INTEGER};
const part=/^\.forge-upload-[0-9a-f-]{36}\.part$/i;
const stamp=s=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');
function nameOf(name){
 if(!validName(name,255)||part.test(name)||/^(?:conin\$|conout\$|con|prn|aux|nul|com[1-9]|lpt[1-9]) *(?:\.|$)/i.test(name))throw Error('名称无效，请去掉路径、保留名称或特殊字符');
 return name;
}
// No user text is interpolated into a command. Move without replacement, even
// if a destination appears between the listing and the actual operation.
async function system(script,env={}){
 const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 return (await execFile(exe,['-NoLogo','-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop';"+script],
  {windowsHide:true,env:{...process.env,...env}})).stdout;
}
async function disks(){
 if(!windows)return ['/'];
 const out=await system("foreach($d in [IO.DriveInfo]::GetDrives()){if($d.DriveType -in 'Fixed','Removable','CDRom','Ram' -and $d.IsReady){$d.Name}}");
 return out.split(/\s+/).filter(s=>/^[a-z]:\\$/i.test(s));
}
function unused(target){
 if(fs.lstatSync(target,{throwIfNoEntry:false}))throw Error('目标已有同名文件或文件夹，请换个名称');
}
async function move(source,target,folder){
 unused(target);
 if(!windows){fs.renameSync(source,target);return;}
 const cross=path.parse(source).root.toLowerCase()!==path.parse(target).root.toLowerCase();
 try{
  await system(!folder?'[IO.File]::Move($env:FORGE_SOURCE,$env:FORGE_TARGET)':cross?
   'Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::MoveDirectory($env:FORGE_SOURCE,$env:FORGE_TARGET,$false)':
   '[IO.Directory]::Move($env:FORGE_SOURCE,$env:FORGE_TARGET)',{FORGE_SOURCE:source,FORGE_TARGET:target});
 }catch{throw Error('移动未完成，请检查权限、同名项目、空间及文件占用，并刷新目录');}
}
function createLocalFiles({trash,drives=disks}){
 const pending=new Map(),confirmations=new Map();
 let roots,expires=0;
 async function volumes(refresh=false){
  if(refresh||!roots||Date.now()>expires){roots=await drives();expires=Date.now()+15000;}
  return roots;
 }
 async function existing(value,folder=false,version){
  if(typeof value!=='string'||value.length>32767||!(windows?/^[a-z]:[\\/]/i:/^\/(?!\/)/).test(value))throw Error('请选择本机磁盘上的路径');
  const file=windows?value.replaceAll('/','\\'):value;
  const root=path.parse(file).root;
  if(!(await volumes()).some(d=>d.toLowerCase()===root.toLowerCase()))throw Error('本机磁盘不可用');
  let full=root;
  for(const piece of file.slice(root.length).split(path.sep)){
   if(!piece)continue;
   full=path.join(full,nameOf(piece));
   if(fs.lstatSync(full).isSymbolicLink())throw Error('请直接打开实际目录，不支持链接或联接点');
  }
  if(!folder&&full===root)throw Error('请选择磁盘中的文件或文件夹');
  const stat=fs.lstatSync(full);
  if(folder?!stat.isDirectory():!stat.isDirectory()&&!stat.isFile())throw Error('文件或目录类型无效');
  if(!folder&&version!==stamp(stat))throw Error('文件已变化，请刷新后再试');
  return {full,stat};
 }
 function cancel(id,client){
  const item=pending.get(id);
  if(!item||item.client!==client||item.saving)return {cancelled:false};
  pending.delete(id);
  try{
   const original=fs.fstatSync(item.fd);
   fs.closeSync(item.fd);
   const now=fs.lstatSync(item.temp,{throwIfNoEntry:false});
   if(now?.ino===original.ino&&now.dev===original.dev)fs.unlinkSync(item.temp);
  }catch{/* Only discard this upload's own unfinished file. */}
  return {cancelled:true};
 }
 function close(client){if(client)confirmations.delete(client);else confirmations.clear();for(const [id,item] of pending)if(!client||client===item.client)cancel(id,item.client);}
 async function request(op,p,client){
  if(typeof client!=='string'||!/^[a-f0-9-]{36}$/.test(client))throw Error('请更新并连接已配对的网页中转服务');
  if(op==='list'){
   if(!p.path)return {path:'',parent:'',entries:(await volumes(true)).map(name=>({name,path:name,folder:true,drive:true}))};
   const {full}=await existing(p.path,true);
   const {cursor=0,filter=''}=p;
   if(!Number.isSafeInteger(cursor)||cursor<0||typeof filter!=='string')throw Error('列表位置无效');
   const search=filter.toLocaleLowerCase();
   const list=(await fs.promises.readdir(full,{withFileTypes:true}))
    .filter(e=>!part.test(e.name)&&e.name.toLocaleLowerCase().includes(search))
    .sort((a,b)=>b.isDirectory()-a.isDirectory()||a.name.localeCompare(b.name,'zh-CN'));
   const page=list.slice(cursor,cursor+160);
   const entries=await Promise.all(page.map(async entry=>{
    const file=path.join(full,entry.name),row={name:entry.name,path:file,folder:entry.isDirectory()};
    try{
     nameOf(entry.name);
     const stat=await fs.promises.lstat(file);
     if(!stat.isFile()&&!stat.isDirectory())return {...row,disabled:true};
     return {...row,version:stamp(stat),size:stat.size,modified:stat.mtimeMs};
    }catch{return {...row,disabled:true};}
   }));
   const parent=path.dirname(full),next=cursor+page.length;
   return {path:full,parent:parent===full?'':parent,entries,total:list.length,nextCursor:next<list.length?next:null};
  }
  if(op==='mkdir'||op==='create'){
   const {full}=await existing(p.path,true);
   const dest=path.join(full,nameOf(p.name));
   unused(dest);
   if(op==='mkdir'){fs.mkdirSync(dest);return {path:dest};}
   if(!Number.isSafeInteger(p.size)||p.size<0)throw Error('文件大小无效');
   if(pending.size>=8)throw Error('请等待正在上传的文件完成');
   const id=randomUUID(),temp=path.join(full,'.forge-upload-'+id+'.part');
   const fd=fs.openSync(temp,'wx',0o600);
   pending.set(id,{temp,dest,fd,size:p.size,offset:0,client});
   return {id,chunkBytes};
  }
  if(op==='cancel')return cancel(p.id,client);
  if(op==='write'||op==='finish'){
   const item=pending.get(p.id);
   if(!item||item.client!==client||item.saving)throw Error('传输已结束，请重新上传');
   if(op==='write'){
    if(p.offset!==item.offset||typeof p.data!=='string'||p.data.length>4*Math.ceil(chunkBytes/3))throw Error('文件分块位置或大小无效');
    const bytes=Buffer.from(p.data,'base64');
    if(!bytes.length||bytes.length>chunkBytes||bytes.toString('base64')!==p.data||item.offset+bytes.length>item.size)throw Error('无效的文件分块');
    let n=0;
    while(n<bytes.length)n+=fs.writeSync(item.fd,bytes,n,bytes.length-n);
    item.offset+=n;
    return {nextOffset:item.offset};
   }
   if(item.offset!==item.size)throw Error('文件上传未完成');
   item.saving=true;
   try{
    await existing(path.dirname(item.dest),true);
    if(stamp(fs.fstatSync(item.fd))!==stamp(fs.lstatSync(item.temp)))throw Error('上传临时文件已变化');
    await move(item.temp,item.dest,false);
    fs.closeSync(item.fd);pending.delete(p.id);
    return {path:item.dest};
   }catch(error){item.saving=false;cancel(p.id,client);throw error;}
  }
  const {full,stat}=await existing(p.path,false,p.version);
  if(op==='read'){
   const offset=p.offset??0;
   if(!stat.isFile()||!Number.isSafeInteger(offset)||offset<0||offset>stat.size)throw Error('文件读取位置无效');
   const fd=fs.openSync(full,'r');
   try{
    const data=Buffer.alloc(Math.min(chunkBytes,stat.size-offset));
    const n=fs.readSync(fd,data,0,data.length,offset);
    if(stamp(fs.fstatSync(fd))!==p.version)throw Error('文件已变化，请重新下载');
    return {name:path.basename(full),size:stat.size,offset,nextOffset:offset+n,data:data.subarray(0,n).toString('base64')};
   }finally{fs.closeSync(fd);}
  }
  if(op==='trash'){
   if(p.confirmed!==true)throw Error('请先确认移到回收站');
   confirmations.delete(client);
   const result=await trash(full,p.version);
   if(result?.recycled===true)return result;
   if(result?.recycled!==false)throw Error('回收结果未知，请刷新目录');
   await existing(full,false,p.version);
   const token=randomUUID();
   confirmations.set(client,{token,full,version:p.version,expires:Date.now()+120000});
   return {recycled:false,token};
  }
  if(op==='permanent'){
   const confirmation=confirmations.get(client);
   if(!confirmation||confirmation.expires<Date.now()||confirmation.token!==p.token||confirmation.full!==full||
    confirmation.version!==p.version||p.confirmed!==true)throw Error('删除确认无效或已过期，请重新操作');
   confirmations.delete(client);
   if(stat.isDirectory())await fs.promises.rm(full,{recursive:true,force:false});
   else await fs.promises.unlink(full);
   return {deleted:true};
  }
  if(op==='rename'||op==='move'){
   const target=op==='move'?path.join((await existing(p.destination,true)).full,path.basename(full)):path.join(path.dirname(full),nameOf(p.name));
   if(stat.isDirectory()&&(target+path.sep).toLowerCase().startsWith((full+path.sep).toLowerCase()))throw Error('文件夹无法移动到自身或其子目录');
   await move(full,target,stat.isDirectory());
   return {path:target};
  }
  throw Error('不支持的文件操作');
 }
 return {request,close};
}
module.exports={createLocalFiles,localCapability};
