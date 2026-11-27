import React, {useState} from 'react';

export default function PasswordSettings({onSaved}) {
 const [open,setOpen]=useState(false),[current,setCurrent]=useState(''),[next,setNext]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const save=async event=>{
  event.preventDefault();setError('');
  if(next!==confirm){setError('两次输入的新口令不一致');return;}
  setBusy(true);
  try{
   const response=await fetch('/api/password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({currentPassword:current,newPassword:next})});
   const result=await response.json();if(!response.ok)throw Error(result.error||'口令修改失败');
   setCurrent('');setNext('');setConfirm('');onSaved();
  }catch(error){setError(error.message);}finally{setBusy(false);}
 };
 return <div className="password-settings">
  <button type="button" className="password-toggle" aria-expanded={open} onClick={()=>{setOpen(!open);setCurrent('');setNext('');setConfirm('');setError('');}}>修改访问口令<span aria-hidden="true">{open?'−':'＋'}</span></button>
  {open&&<form onSubmit={save}>
   <p>修改后，所有网页都需要重新登录。本机插件继续保持连接。</p>
   <label htmlFor="current-password">当前口令<input id="current-password" type="password" autoComplete="current-password" value={current} onChange={event=>setCurrent(event.target.value)} required maxLength={256} disabled={busy}/></label>
   <label htmlFor="new-password">新口令<input id="new-password" type="password" autoComplete="new-password" value={next} onChange={event=>setNext(event.target.value)} required minLength={8} maxLength={256} placeholder="至少 8 个字符" disabled={busy}/></label>
   <label htmlFor="confirm-password">确认新口令<input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={event=>setConfirm(event.target.value)} required minLength={8} maxLength={256} disabled={busy}/></label>
   {error&&<p className="error-text" role="alert">{error}</p>}
   <button className="primary" disabled={busy}>{busy?'正在保存…':'保存新口令'}</button>
  </form>}
 </div>;
}
