import React,{useEffect,useRef,useState} from 'react';

export default function InteractivePreview({html,diagram,title='交互预览'}) {
 const frame=useRef(),[ready,setReady]=useState(false),[height,setHeight]=useState(360),[error,setError]=useState(''),[expanded,setExpanded]=useState(false);
 useEffect(()=>{
  const receive=e=>{if(e.source!==frame.current?.contentWindow)return;const data=e.data;
   if(data?.type==='forge-preview-ready')setReady(true);
   if(data?.type==='forge-preview-height'&&Number.isFinite(data.height))setHeight(Math.max(180,Math.min(640,data.height)));
   if(data?.type==='forge-preview-error')setError(String(data.message).slice(0,500));
  };window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
 },[]);
 useEffect(()=>{
  if(!ready)return;
  const send=()=>frame.current?.contentWindow?.postMessage({type:'forge-preview-render',html,diagram,theme:document.documentElement.dataset.theme||'dark'},'*');
  send();const observer=new MutationObserver(send);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});return()=>observer.disconnect();
 },[ready,html,diagram]);
 useEffect(()=>{if(!expanded)return;const close=e=>{if(e.key==='Escape')setExpanded(false);};document.addEventListener('keydown',close);return()=>document.removeEventListener('keydown',close);},[expanded]);
 return <div className={'interactive-preview '+(expanded?'preview-expanded':'')}><div className="module-toolbar"><strong>{title}</strong><button aria-label={expanded?'收起预览':'放大预览'} onClick={()=>setExpanded(v=>!v)}>{expanded?'收起':'放大'}</button></div>{error&&<p className="error-text" role="alert">{error}</p>}<iframe ref={frame} src="/render.html" title={title} sandbox="allow-scripts" referrerPolicy="no-referrer" style={{height:expanded?'100%':height}}/></div>;
}
