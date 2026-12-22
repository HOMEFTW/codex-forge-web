import React,{useEffect,useRef,useState} from 'react';
import {downloadFile,fileSize,saveDownload,uploadFile} from './transfer-client.js';
import './local-files.css';

const actions={mkdir:'新建文件夹',rename:'重命名',trash:'移到回收站',permanent:'永久删除'};
const refOf=({path,version})=>({path,version});
function humanError(error){
 return ({EPERM:'没有操作权限，或文件正在使用',EACCES:'当前系统账户无权访问此位置',ENOENT:'文件或目录不存在，请刷新',EEXIST:'已有同名项目',EBUSY:'文件正在使用',ENOSPC:'磁盘空间不足'})[error.code]||error.message;
}

export default function LocalFiles({call,prepareUpload,capability,online,onClose,onAttach,Icon}){
 const dialog=useRef(null),input=useRef(null),transfer=useRef(null),list=useRef(null);
 const [page,setPage]=useState({path:'',entries:[]}),[address,setAddress]=useState(''),[filter,setFilter]=useState('');
 const [selected,select]=useState(null),[moving,setMoving]=useState(null),[action,setAction]=useState(null),[name,setName]=useState('');
 const [busy,setBusy]=useState(false),[progress,setProgress]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const available=online&&!!capability,disabled=!available||busy;
 const run=async task=>{
  if(busy)return;
  setBusy(true);setError('');setNotice('');
  try{await task();}catch(e){if(e.name==='AbortError')setNotice('传输已取消');else setError(humanError(e));}
  finally{setProgress(null);setBusy(false);transfer.current=null;}
 };
 async function load(path,search='',cursor=0){
  const result=await call('files/list',{path,filter:search,cursor});
  setPage(prev=>cursor?{...result,search,entries:[...prev.entries,...result.entries]}:{...result,search});
  setAddress(result.path);setFilter(search);
  if(!cursor){select(null);if(list.current)list.current.scrollTop=0;}
 }
 const browse=(path,search,cursor)=>run(()=>load(path,search,cursor));
 useEffect(()=>{
  const el=dialog.current;el.showModal();
  return()=>{transfer.current?.abort();el.close();};
 },[]);
 useEffect(()=>{
  if(available){
   if(!busy)browse(page.path,filter);
  }else {setAction(null);setMoving(null);select(null);}
 },[available]);
 function prompt(type){
  setError('');setNotice('');setAction({type,item:selected});setName(type==='rename'?selected.name:'');
 }
 async function commit(){
  const {type,item,token}=action;
  const data=type==='mkdir'?{path:page.path,name}:type==='rename'?{...refOf(item),name}:{...refOf(item),token,confirmed:true};
  const result=await call('files/'+type,data);
  if(type==='trash'&&result.recycled===false&&result.token){
   setAction({type:'permanent',item,token:result.token});
   return;
  }
  setAction(null);setNotice(({mkdir:'已创建文件夹',rename:'已重命名',trash:'已移到回收站',permanent:'已永久删除'})[type]);
  await load(page.path,filter);
 }
 function options(label){
  const controller=transfer.current=new AbortController();
  return {signal:controller.signal,onProgress:(done,total)=>setProgress({label,done,total})};
 }
 async function upload(files){
  const waiting=options('等待连接，已保留所选文件');
  waiting.onProgress(0,0);
  const {localFiles}=await prepareUpload(waiting.signal);
  waiting.signal.throwIfAborted();
  if(localFiles?.version!==1)throw Error('请更新桌面端的网页聊天连接器后再上传');
  let count=0;
  try{
   const local=(method,params)=>call(method.replace('transfer/','files/'),{...params,path:page.path});
   for(const file of files){
    await uploadFile(local,file,localFiles,options('上传 '+file.name));count++;
    if(transfer.current.signal.aborted)break;
   }
  }finally{
   if(count){setNotice('已上传 '+count+' 个文件');await load(page.path);}
  }
 }
 async function download(){
  const file=await downloadFile(call,'files/read',refOf(selected),options('下载 '+selected.name));
  saveDownload(file);setNotice('已交给浏览器下载');
 }
 const removing=['trash','permanent'].includes(action?.type);
 return <dialog className="local-files" ref={dialog} aria-label="本机文件" onCancel={e=>{e.preventDefault();if(busy)return;if(action)setAction(null);else onClose();}}>
  <header><Icon name="computer" size={21}/><h2>本机文件</h2><button aria-label="关闭文件管理" disabled={busy&&!transfer.current} onClick={onClose}><Icon name="close"/></button></header>
  <input hidden type="file" multiple ref={input} onChange={e=>{const files=Array.from(e.target.files);e.target.value='';if(files.length)run(()=>upload(files));}}/>
  {!available?<p role="status">{online?'请更新桌面端的网页聊天连接器和中转服务后使用文件管理。':'等待本机连接。'}</p>:<>
   <div className="local-workspace" inert={!!action||busy}>
    <form className="local-path" onSubmit={e=>{e.preventDefault();browse(address);}}>
     <button type="button" aria-label="所有磁盘" title="所有磁盘" onClick={()=>browse('')}><Icon name="computer"/></button>
     <button type="button" aria-label="上一级" title="上一级" disabled={!page.path} onClick={()=>browse(page.parent)}><Icon name="arrow"/></button>
     <input aria-label="目录路径" placeholder="此电脑" value={address} onChange={e=>setAddress(e.target.value)}/>
     <button>前往</button><button type="button" aria-label="刷新目录" onClick={()=>browse(page.path,filter)}><Icon name="refresh" size={16}/></button>
    </form>
    <div className="local-tools">
     <button disabled={!page.path} onClick={()=>prompt('mkdir')}><Icon name="plus" size={15}/>新建文件夹</button>
     <button disabled={!page.path} onClick={()=>input.current.click()}><Icon name="arrow" size={15}/>上传</button>
     {page.path&&<form onSubmit={e=>{e.preventDefault();browse(page.path,filter);}}><input aria-label="筛选文件" placeholder="在此目录搜索" value={filter} onChange={e=>setFilter(e.target.value)}/><button aria-label="搜索目录"><Icon name="search" size={16}/></button></form>}
    </div>
    <div className="local-list" ref={list} aria-label="目录内容">
     {page.entries.map(row=><div key={row.path} className={'local-row'+(selected?.path===row.path?' picked':'')}>
      <button disabled={row.disabled||!!moving&&!row.folder} title={row.disabled?'链接或无权访问':row.name} onClick={()=>row.folder?browse(row.path):select(row)}>
       <Icon name={row.drive?'computer':row.folder?'folder':'file'}/><span>{row.name}</span>
       <small>{row.disabled?'不可用':row.drive?'磁盘':row.folder?'文件夹':fileSize(row.size)}</small>
       <time>{row.modified?new Date(row.modified).toLocaleDateString():''}</time>
      </button>
      {!row.drive&&!moving&&<button disabled={row.disabled} title={'管理 '+row.name} aria-label={'管理 '+row.name} aria-pressed={selected?.path===row.path} onClick={()=>select(selected?.path===row.path?null:row)}><Icon name="more"/></button>}
     </div>)}
     {!page.entries.length&&!busy&&<p>{!page.path?'暂无可访问的磁盘':filter?'没有匹配的文件':'空文件夹'}</p>}
     {page.nextCursor!=null&&<button onClick={()=>browse(page.path,page.search,page.nextCursor)}>加载更多 · 已显示 {page.entries.length} / {page.total}</button>}
    </div>
    <footer>
     {moving?<><span title={moving.path}>移动「{moving.name}」到当前文件夹</span><button onClick={()=>setMoving(null)}>取消</button>
      <button className="local-primary" disabled={!page.path} onClick={()=>run(async()=>{
       await call('files/move',{...refOf(moving),destination:page.path});setMoving(null);setNotice('已移动到当前文件夹');await load(page.path);
      })}>移动到这里</button></>:selected?<><span title={selected.path}>{selected.name}</span>
      {!selected.folder&&<><button className="local-primary" onClick={()=>onAttach(selected)}>添加到会话</button><button onClick={()=>run(download)}>下载</button></>}
      <button onClick={()=>prompt('rename')}>重命名</button>
      <button onClick={()=>{setMoving(selected);select(null);setError('');}}>移动</button>
      <button className="local-danger" onClick={()=>prompt('trash')}>删除</button></>:<span>{page.path?(page.total??0)+' 项 · 点名称打开，点 … 管理':'选择本机磁盘'}</span>}
    </footer>
   </div>
   {action&&<div className="local-confirm"><form key={action.type} role="alertdialog" aria-label={actions[action.type]} onSubmit={e=>{e.preventDefault();if(!disabled)run(commit);}}>
     <h3>{action.type==='permanent'?'无法移到回收站，是否永久删除？':actions[action.type]+(removing?'？':'')}</h3>
     <p>{action.type==='mkdir'?page.path:action.item.path}</p>
     {removing?<>{action.item.folder&&<p>操作将包括文件夹内的所有内容。</p>}{action.type==='permanent'&&<strong className="local-danger">永久删除后无法从回收站恢复。</strong>}</>:
       <input autoFocus required maxLength={255} aria-label="名称" value={name} onChange={e=>setName(e.target.value)}/>}
     {error&&<p role="alert">{error}</p>}
     <div><button type="button" autoFocus={removing} disabled={busy} onClick={()=>{setAction(null);setError('');}}>取消</button>
      <button className={removing?'local-danger':'local-primary'} disabled={disabled||!removing&&!name}>{actions[action.type]}</button></div>
   </form></div>}
  </>}
   {progress?<div className="local-progress" role="status"><span>{progress.label}</span><progress value={progress.done} max={progress.total||1}/>{fileSize(progress.done)} / {fileSize(progress.total)}<button onClick={()=>transfer.current?.abort()}>取消</button></div>:!action&&<>
    {error&&<p role="alert">{error}</p>}{(busy||notice)&&<p role="status">{busy?'处理中…':notice}</p>}
   </>}
 </dialog>;
}
