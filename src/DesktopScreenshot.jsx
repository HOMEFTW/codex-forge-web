import React,{useEffect,useImperativeHandle,useRef,useState} from 'react';
import {screenshotImage} from './screenshot.js';
import './screenshot.css';

export default function DesktopScreenshot({ref,open,onClose,onBusy,call,capability,online}){
 const [image,setImage]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[zoom,setZoom]=useState(false);
 const version=useRef(0),mounted=useRef(true),pending=useRef(false),url=useRef(null),dialog=useRef();
 const clear=()=>{if(url.current)URL.revokeObjectURL(url.current);url.current=null;setImage(null);setZoom(false);};
 useEffect(()=>()=>{mounted.current=false;version.current++;if(url.current)URL.revokeObjectURL(url.current);},[]);
 useEffect(()=>{if(!online){version.current++;clear();}},[online]);
 useEffect(()=>{if(open){const previous=document.activeElement;dialog.current?.focus();return()=>previous?.isConnected&&previous.focus();}},[open]);
 const capture=async()=>{
  if(pending.current)return;
  clear();setError('');
  if(!online){setError('本机尚未连接，请连接后再获取截屏。');return;}
  if(capability?.version!==1||capability.state!=='ready'){setError(capability?.reason||'请更新配套的 Forge API 7 客户端，并审阅网页聊天的截屏权限。');return;}
  const current=++version.current;pending.current=true;setBusy(true);onBusy(true);
  try{
   const result=await call('screenshot',{userConfirmed:true});
   if(!mounted.current||current!==version.current)return;
   const value=screenshotImage(result);url.current=URL.createObjectURL(value.blob);setImage({...value,url:url.current});
  }catch(e){if(mounted.current&&current===version.current)setError(e.message);}
  finally{pending.current=false;if(mounted.current){setBusy(false);onBusy(false);}}
 };
 useImperativeHandle(ref,()=>({capture}));
 const close=()=>{version.current++;clear();onClose();};
 if(!open)return null;
 const keyDown=e=>{
  if(e.key==='Escape'){e.preventDefault();close();}
  if(e.key==='Tab'){const controls=[...dialog.current.querySelectorAll('button:not(:disabled),a[href]')];const first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}
 };
 return <div className="screenshot-backdrop" onClick={e=>{if(e.target===e.currentTarget)close();}}><section className="screenshot-dialog" role="dialog" aria-modal="true" aria-label="电脑截屏" ref={dialog} tabIndex={-1} onKeyDown={keyDown}><header><h2>电脑截屏</h2><button onClick={close} aria-label="关闭截屏">×</button></header><p>截取本机当前主屏幕。每次点击获取一张图片。</p>{!online?<p role="status">等待本机连接。</p>:busy&&<p role="status">正在获取截屏…</p>}{error&&<p className="error-text" role="alert">{error}</p>}{image&&<><div className={'screenshot-preview '+(zoom?'zoomed':'')}><button onClick={()=>setZoom(v=>!v)} aria-label={zoom?'适应窗口':'放大截屏'}><img src={image.url} alt="本机主屏幕截屏"/></button></div><p className="screenshot-meta">{image.displayName} · {image.width} × {image.height} · {image.capturedAt.toLocaleTimeString()}</p></>}<footer><button onClick={capture} disabled={busy||!online}>{busy?'正在获取…':'重新截屏'}</button>{image&&<><button onClick={()=>setZoom(v=>!v)}>{zoom?'适应窗口':'放大查看'}</button><a href={image.url} download={image.name}>下载截屏</a></>}</footer></section></div>;
}
