import React,{useEffect,useRef,useState} from 'react';
import {desktopPrompt} from '../shared/file-references.cjs';

export default function EditMessage({edit,onClose,onSend,blocked}){
 const {item,original}=edit;
 const prompt=desktopPrompt(original),initial=prompt?.text??original;
 const [value,setValue]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const dialog=useRef(),field=useRef(),pending=useRef(false);
 useEffect(()=>{
  const el=dialog.current;
  el.showModal();field.current.focus();field.current.setSelectionRange(initial.length,initial.length);
  return ()=>el.close();
 },[]);
 const submit=async event=>{
  event.preventDefault();
  if(pending.current||blocked||!value.trim()||value===initial)return;
  pending.current=true;setBusy(true);setError('');
  try{
   const text=prompt?original.replace(/\r\n/g,'\n').slice(0,initial.length?-initial.length:undefined)+value:value;
   await onSend(text);
  }catch(e){setError(e.message);}
  finally{pending.current=false;setBusy(false);}
 };
 return <dialog ref={dialog} className="edit-question" aria-labelledby="edit-title" aria-describedby="edit-warning" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
  <form onSubmit={submit}>
   <h2 id="edit-title">编辑提问</h2>
   <textarea ref={field} aria-label="提问内容" readOnly={busy} value={value} onChange={e=>setValue(e.target.value)}/>
   {(prompt||item.content.length>1)&&<small>原有附件和其他输入将保留。</small>}
   <p id="edit-warning">重新发送将在原对话中替换这条提问，移除原回答及之后的所有消息。已经修改的文件会保留。</p>
   {error&&<p role="alert" className="error-text">{error}</p>}
   <footer><button type="button" disabled={busy} onClick={onClose}>取消</button>
    <button className="primary" disabled={busy||blocked||!value.trim()||value===initial}>{busy?'正在重发…':'确认并重新发送'}</button></footer>
  </form>
 </dialog>;
}
