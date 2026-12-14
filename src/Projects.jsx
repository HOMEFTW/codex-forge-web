import React,{useEffect,useRef,useState} from 'react';
import './projects.css';

export const projectPath=p=>p?.roots?.[0]?.path||p?.path||p?.cwd;
const basename=path=>path?.split(/[\\/]/).filter(Boolean).at(-1);
const label=p=>p.name||p.title||basename(projectPath(p))||'未命名项目';
const pathKey=path=>{
 const value=path?.replaceAll('\\','/').replace(/\/+$/,'');
 return /^[A-Za-z]:/.test(value)?value.toLowerCase():value;
};
function contains(p,cwd){
 return !!cwd&&(p.roots?.length?p.roots:[{path:projectPath(p)}]).some(root=>pathKey(root.path)===pathKey(cwd));
}
export function threadProject(thread,projects,filter){
 if(!thread)return null;
 if(thread.projectId)return projects.find(p=>p.id===thread.projectId);
 if(thread.projectDetached)return null;
 return filter&&contains(filter,thread.cwd)?filter:projects.find(p=>contains(p,thread.cwd));
}

export function ProjectList({projects,project,onSelect,onOpen,ready,canManage,Icon}){
 return <>
  <div className="section-label">项目<div className="project-tools">
   <button aria-label="全部项目" title="全部项目" onClick={()=>onSelect(null)}><Icon name="folder" size={15}/></button>
   {canManage&&<button aria-label="添加项目文件夹" title="添加项目文件夹" onClick={()=>onOpen({type:'add'})}><Icon name="plus" size={17}/></button>}
  </div></div>
  {projects.length?projects.map(p=><div key={p.id} className={'project-entry'+(project?.id===p.id?' selected':'')}>
   <button className="project-row" title={projectPath(p)} aria-pressed={project?.id===p.id} onClick={()=>onSelect(project?.id===p.id?null:p)}>
    <Icon name="folder" size={16}/><span>{label(p)}</span>
   </button>
   {canManage&&<button className="remove-project" aria-label={'移除项目 '+label(p)} title="从项目列表移除" onClick={()=>onOpen({type:'remove',project:p})}><Icon name="close" size={15}/></button>}
  </div>):<p className="empty-project">{ready?'没有项目':'正在载入…'}</p>}
 </>;
}

export function ProjectDialog({action,projects,online,onSave,onClose}){
 const dialog=useRef(null),inFlight=useRef(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [path,setPath]=useState(''),[name,setName]=useState('');
 const [idempotencyKey]=useState(()=>crypto.randomUUID());
 const {type,project,thread}=action;
 const add=type==='add',remove=type==='remove';
 const title=add?'添加项目文件夹':remove?'移除项目文件夹？':'管理聊天项目';
 useEffect(()=>{
  const el=dialog.current;
  el.showModal();
  return()=>el.close();
 },[]);
 const save=async params=>{
  if(inFlight.current||!online)return;
  inFlight.current=true;setBusy(true);setError('');
  try{await onSave(params);onClose();}
  catch(e){setError(e.message);inFlight.current=false;setBusy(false);}
 };
 const submit=e=>{
  e.preventDefault();
  if(remove)return save({projectId:project.id});
  const folder=path.trim();
  if(!folder)return setError('请输入文件夹路径');
  if(projects.some(p=>contains(p,folder)))return setError('这个文件夹已在项目列表中');
  return save({name:name.trim()||basename(folder)||folder,roots:[{path:folder}],idempotencyKey});
 };
 const disabled=busy||!online;
 return <dialog className="project-dialog" aria-labelledby="project-heading" ref={dialog} onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
  <h2 id="project-heading">{title}</h2>
  {add||remove?<form onSubmit={submit}>
   {add?<><p>输入运行 Forge 的电脑上已有的文件夹路径。</p>
    <label>文件夹路径<input autoFocus required placeholder="D:\Code\my-project" value={path} onChange={e=>setPath(e.target.value)}/></label>
    <label>项目名称（可选）<input placeholder={basename(path.trim())||'默认使用文件夹名称'} value={name} onChange={e=>setName(e.target.value)}/></label>
   </>:<><strong>{label(project)}</strong><small>{project.roots?.map(root=>root.path).join('、')||projectPath(project)}</small>
    <p>此项目也会从桌面端的项目列表移除。磁盘文件和聊天记录都会保留。</p></>}
   <footer><button type="button" disabled={busy} onClick={onClose}>取消</button><button className={remove?'project-danger':'primary'} disabled={disabled}>{busy?'正在保存…':remove?'确认移除':'添加项目'}</button></footer>
  </form>:<>
   <p>选择项目即可加入或移动聊天。工作目录保持不变。</p>
   <div className="project-options">
    {projects.map(p=><button key={p.id} disabled={disabled||p.id===thread.projectId} onClick={()=>save({threadId:thread.id,projectId:p.id})}>
     <span>{label(p)}<small>{projectPath(p)}</small></span>
     {p.id===project?.id&&<em>{thread.projectId?'当前项目':'按目录归类'}</em>}
    </button>)}
    {!projects.length&&<p>请先在侧栏的「项目」旁点击 ＋ 添加文件夹。</p>}
   </div>
   <footer>{(project||thread.projectId)&&<button className="project-danger" disabled={disabled} onClick={()=>save({threadId:thread.id,projectId:''})}>从项目移出</button>}
   <button disabled={busy} onClick={onClose}>取消</button></footer>
  </>}
  {(!online||error)&&<p className="error-text" role="alert">{online?error:'正在等待本机连接'}</p>}
 </dialog>;
}
