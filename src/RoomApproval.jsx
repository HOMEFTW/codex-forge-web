import React,{useEffect,useRef,useState} from 'react';
import {FileChanges} from './TranscriptItem.jsx';

const titles={
 'item/commandExecution/requestApproval':'执行命令审批',
 'item/fileChange/requestApproval':'文件修改审批',
 'item/permissions/requestApproval':'权限申请',
};

export default function RoomApproval({target,call,onClose}){
 const dialog=useRef(),sending=useRef(false);
 const [review,setReview]=useState(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const element=dialog.current;
  element.showModal();
  return()=>element.close();
 },[]);
 useEffect(()=>{
  let current=true;
  call('plugins',{action:'approval.read',...target}).then(value=>{if(current)setReview(value);}).catch(err=>{if(current)setError(err.message);});
  return()=>{current=false;};
 },[call,target,attempt]);
 const submit=async(event,decision)=>{
  if(!event.isTrusted||!review?.approval.decisions.includes(decision)||sending.current)return;
  sending.current=true;setBusy(true);
  try{
   await call('plugins',{action:'approval.respond',...target,ticket:review.ticket,decision,userConfirmed:true});
   onClose();
  }catch(err){setError(err.message);setReview(null);}
  finally{sending.current=false;setBusy(false);}
 };
 const approval=review?.approval,params=approval?.params,permissions=approval?.method==='item/permissions/requestApproval';
 return <dialog ref={dialog} className="room-approval" aria-labelledby="room-approval-title" onCancel={event=>{event.preventDefault();if(!sending.current)onClose();}}>
  <header><h2 id="room-approval-title">{titles[approval?.method]||'审阅聊天室操作'}</h2></header>
  <div className="room-approval-body" aria-busy={!review&&!error}>
   {error?<p className="error-text" role="alert">{error}</p>:!approval?<p role="status">正在读取审批详情…</p>:<>
    <dl><dt>房间</dt><dd>{review.roomName}</dd><dt>成员</dt><dd>{review.memberName||'Codex'}</dd><dt>工作目录</dt><dd><code>{approval.cwd}</code></dd></dl>
    {params.reason&&<p>{params.reason}</p>}
    {params.command&&<pre>{params.command}</pre>}
    {params.networkApprovalContext&&<pre>{JSON.stringify(params.networkApprovalContext,null,2)}</pre>}
    {permissions&&<pre>{JSON.stringify(params.permissions,null,2)}</pre>}
    {approval.changes&&<FileChanges changes={approval.changes}/>}
    <details><summary>原始请求</summary><pre>{JSON.stringify(params,null,2)}</pre></details>
    {approval.reason&&<p role="status">{approval.reason}</p>}
   </>}
  </div>
  <footer aria-busy={busy}>
   <button type="button" disabled={busy} onClick={onClose}>返回</button>
   {error&&<button type="button" onClick={()=>{setError('');setAttempt(value=>value+1);}}>重新读取</button>}
   {approval?.decisions.includes('decline')&&<button type="button" disabled={busy} onClick={event=>void submit(event,'decline')}>拒绝</button>}
   {approval?.decisions.includes('accept')&&<button type="button" className="primary" disabled={busy} onClick={event=>void submit(event,'accept')}>{permissions?'仅本回合允许':'允许一次'}</button>}
   {busy&&<span className="room-approval-busy" role="status">正在提交…</span>}
  </footer>
 </dialog>;
}
