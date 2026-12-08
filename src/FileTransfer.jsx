import React,{useState,useEffect,useRef,useMemo,useImperativeHandle} from 'react';
import {chatFiles,fileSize,uploadFile,downloadFile,saveDownload} from './transfer-client.js';
import './transfer.css';
export default function FileTransfer({ref,open,onClose,call,capability,online,items,threadId,onAttach,isServer=false}) {
 const [files,setFiles]=useState([]),[cursor,setCursor]=useState(null),[busy,setBusy]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(false);
 const picker=useRef(),dialog=useRef(),operation=useRef(),mounted=useRef(true);
 const supported=capability?.version===1,linked=useMemo(()=>chatFiles(items),[items]);
 useEffect(()=>()=>{mounted.current=false;operation.current?.abort();},[]);
 useEffect(()=>{if(!online)operation.current?.abort();},[online]);
 useEffect(()=>{
  if(!open)return;const previous=document.activeElement;dialog.current?.focus();
  return()=>previous?.isConnected&&previous.focus();
 },[open]);
 useEffect(()=>{
  if(!open||!online||!supported)return;let disposed=false;setLoading(true);
  call('transfer/list',{}).then(result=>{if(!disposed){setFiles(result.files);setCursor(result.nextCursor);}}).catch(e=>{if(!disposed)setError(e.message);}).finally(()=>{if(!disposed)setLoading(false);});
  return()=>{disposed=true;};
 },[open,online,supported,call]);
 const run=async(label,task)=>{
  if(operation.current){setError('已有文件正在传输，请完成或取消后再上传。');return false;}
  const controller=new AbortController();operation.current=controller;setError('');setNotice('');setBusy({label,done:0,total:0});
  const progress=(done,total)=>{if(mounted.current)setBusy(current=>({...current,done,total}));};
  try{await task(controller.signal,progress);return true;}catch(e){if(mounted.current){if(e.name==='AbortError')setNotice('传输已取消');else setError(e.message);}return false;}
  finally{operation.current=null;if(mounted.current)setBusy(null);}
 };
 const upload=(selected,onUploaded)=>{
  if(!online||!supported){setError(!online?(isServer?'服务器尚未连接，请稍后重试。':'本机尚未连接，请连接后再上传。'):'当前运行端尚未支持上传，请更新网页后重连。');return Promise.resolve(false);}
  return run('准备上传',async(signal,onProgress)=>{
  let count=0;
  for(const file of selected){
   if(signal.aborted)throw new DOMException('传输已取消','AbortError');
   setBusy({label:'上传 '+file.name,done:0,total:file.size});
   const result=await uploadFile(call,file,capability,{signal,onProgress});count++;
   if(mounted.current){setFiles(previous=>[result,...previous.filter(entry=>entry.id!==result.id)]);onUploaded?.(result,file);}
  }
  if(mounted.current)setNotice(onUploaded?`${count} 个文件已加入聊天附件。`:`${count} 个文件已保存到${isServer?'服务器':'本机'}，可点击“加入聊天”。`);
 });};
 useImperativeHandle(ref,()=>({upload}));
 const download=(name,method,params)=>run('下载 '+name,async(signal,onProgress)=>{
  const result=await downloadFile(call,method,params,{signal,onProgress});saveDownload(result);if(mounted.current)setNotice('已交给浏览器保存：'+result.name);
 });
 const more=async()=>{setLoading(true);try{const result=await call('transfer/list',{cursor});setFiles(previous=>[...previous,...result.files.filter(file=>!previous.some(existing=>existing.id===file.id))]);setCursor(result.nextCursor);}catch(e){setError(e.message);}finally{setLoading(false);}};
 if(!open)return null;
 const keyDown=e=>{
  if(e.key==='Escape'){e.preventDefault();onClose();}
  if(e.key==='Tab'){const nodes=[...dialog.current.querySelectorAll('button:not(:disabled),input:not(:disabled):not([hidden])')];const first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&(document.activeElement===first||document.activeElement===dialog.current)){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}
 };
 return <div className="modal-backdrop" onClick={onClose}><section ref={dialog} tabIndex={-1} className="transfer-modal" role="dialog" aria-modal="true" aria-label="传输文件" onClick={e=>e.stopPropagation()} onKeyDown={keyDown}>
  <header><h2>传输文件</h2><button aria-label="关闭文件传输" onClick={onClose}>×</button></header>
  <p className="transfer-hint">上传到{isServer?'服务器工作区':'运行 Codex 的电脑'}，或将文件下载到当前设备。每个文件最大 64 MB。</p>
  {!online?<p className="transfer-warning" role="status">{isServer?'服务器尚未连接，请稍后重试。':'本机尚未连接，请保持 Codex Forge 和网页聊天插件运行。'}</p>:!supported&&<p className="transfer-warning" role="status">当前运行端尚未支持上传，请更新网页后重连。聊天中的文件仍可下载。</p>}
  <div className="transfer-upload"><input ref={picker} hidden type="file" multiple onChange={e=>{const selected=[...e.target.files];e.target.value='';if(selected.length)void upload(selected);}}/><button className="primary" disabled={!online||!supported||!!busy} onClick={()=>picker.current.click()}>选择文件上传</button><span>支持任意文件格式</span></div>
  {busy&&<div className="transfer-progress" role="status"><div><span>{busy.label}</span><button onClick={()=>operation.current?.abort()}>取消传输</button></div><progress max={busy.total||1} value={busy.done}/><small>{fileSize(busy.done)} / {fileSize(busy.total)} · {busy.total?Math.round(busy.done/busy.total*100):0}%</small></div>}
  {error&&<p className="error-text" role="alert">{error}</p>}{notice&&<p className="transfer-notice" role="status">{notice}</p>}
  <div className="transfer-section"><h3>{isServer?'已上传到服务器':'已上传到本机'}</h3>{!files.length&&<p className="transfer-hint">{loading?'正在读取…':'还没有已上传的文件'}</p>}
   {files.map(file=><div className="transfer-file" key={file.id}><div><strong>{file.name}</strong><small>{fileSize(file.size)} · {new Date(file.createdAt).toLocaleString()}</small><small className="transfer-path" title={file.path}>{file.path}</small></div><div className="transfer-actions"><button disabled={!online||!!busy} onClick={()=>{onAttach(file);setNotice('已加入输入框：'+file.name+'，点击发送后 Codex 才会读取。');}}>加入聊天</button><button disabled={!online||!!busy} onClick={()=>void download(file.name,'transfer/read',{id:file.id})}>下载</button></div></div>)}
   {cursor!==null&&<button disabled={loading||!online||!!busy} onClick={()=>void more()}>加载更多文件</button>}
  </div>
  <div className="transfer-section"><h3>当前聊天的文件</h3><p className="transfer-hint">来自已加载的消息；需要更早的文件时，先在聊天中加载历史消息。</p>{!linked.length&&<p className="transfer-hint">{threadId?'当前消息中没有文件链接':'选择聊天后，可在这里下载消息中的文件。'}</p>}
   {linked.map(file=><div className="transfer-file" key={file.reference}><div><strong>{file.name}</strong><small className="transfer-path" title={file.reference}>{file.reference}</small></div><div className="transfer-actions"><button disabled={!online||!!busy} onClick={()=>void download(file.name,'attachment/read',{threadId,turnId:file.item.turnId,itemId:file.item.id,reference:file.reference})}>下载</button></div></div>)}
  </div>
  <p className="transfer-hint transfer-footer">上传完成的文件会保留在{isServer?'服务器工作区':'本机'}。关闭面板后传输继续，锁定网页会取消未完成的传输。</p>
 </section></div>;
}
