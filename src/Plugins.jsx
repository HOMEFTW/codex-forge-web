import React,{useEffect,useRef,useState} from 'react';
import {readPluginDocument} from './plugin-resource.js';
import {handleLocalPanelRequest,localPanelCapabilities} from './plugin-bridge.js';
import './plugins.css';

function PluginPanel({plugin,panel,threadId,call,subscribe,theme,onClose,onMode,mode}){
 const frame=useRef(),session=useRef(),[document,setDocument]=useState(null),[ready,setReady]=useState(false),[error,setError]=useState(''),[limitations,setLimitations]=useState([]);
 useEffect(()=>{
  const controller=new AbortController();let opened;
  void (async()=>{
   opened=await call('plugins',{action:'open',pluginId:plugin.id,panelId:panel.id,threadId:threadId||null});
   if(controller.signal.aborted){await call('plugins',{action:'close',handle:opened.handle});return;}
   session.current=opened;setLimitations(opened.limitations||[]);
   setDocument(await readPluginDocument(call,opened,controller.signal));
  })().catch(e=>{if(!controller.signal.aborted)setError(e.message);});
  return()=>{controller.abort();session.current=null;if(opened)void call('plugins',{action:'close',handle:opened.handle}).catch(()=>{});};
 },[plugin.id,panel.id,threadId,call]);
 useEffect(()=>{
  const receive=async event=>{
   if(event.source!==frame.current?.contentWindow)return;
   const data=event.data,view=session.current;
   if(data?.type==='forge-web-plugin-ready'){setReady(true);return;}
   if(!view)return;
   const post=value=>frame.current?.contentWindow?.postMessage(value,'*');
   if(data?.type==='forge-web-plugin-loaded'){
    post({forgePluginEvent:{name:'context.changed',value:view.context}});
    post({forgePluginEvent:{name:'theme.changed',value:{tokens:theme==='light'?{'--forge-background':'#fff','--forge-foreground':'#222'}:{'--forge-background':'#181818','--forge-foreground':'#e8e8e8'}}}});return;
   }
   const request=view.bridge==='fastCanvas'?data?.fastCanvasRequest:data?.forgePluginRequest;
   if(!request||!Number.isSafeInteger(request.id)||typeof request.method!=='string')return;
   const reply=(result,error)=>post(view.bridge==='fastCanvas'?{fastCanvasReply:request.id,result,...error?{error:error.message,code:error.code}: {}}:{forgePluginReply:{id:request.id,result,...error?{error:{message:error.message,code:error.code||'REQUEST_FAILED'}}:{}}});
   try{
    if(handleLocalPanelRequest(view,request,{reply,close:onClose,mode:onMode}))return;
    let result=await call('plugins',{action:'call',handle:view.handle,method:request.method,args:request.args||{}});
    if(view.bridge==='sdk'&&request.method==='capabilities.get')result=localPanelCapabilities(result);
    if(session.current===view)reply(view.bridge==='fastCanvas'&&request.method==='bootstrap'?{...result,panel:{...result.panel,mode}}:result);
   }catch(e){if(session.current===view)reply(null,e);}
  };
  window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
 },[call,onClose,onMode,mode,theme]);
 useEffect(()=>{if(ready&&document)frame.current?.contentWindow?.postMessage({type:'forge-web-plugin-load',html:document},'*');},[ready,document]);
 useEffect(()=>subscribe(event=>{
  const view=session.current,p=event.params;if(!view||p?.handle!==view.handle)return;
  if(event.method==='webPlugins/invalidated'){session.current=null;setDocument(null);setError(p.reason||'插件状态已变化，请重新打开');}
  if(event.method==='webPlugins/event')frame.current?.contentWindow?.postMessage(view.bridge==='fastCanvas'?{fastCanvasEvent:p.event}:{forgePluginEvent:p.event},'*');
 }),[subscribe]);
 return <section className="web-plugin-panel"><header><button onClick={onClose} aria-label="返回插件列表">‹</button><strong>{plugin.name} · {panel.title}</strong><button onClick={onClose} aria-label="关闭插件页面">×</button></header>{limitations.length>0&&<details className="plugin-limitations"><summary>使用说明</summary>{limitations.map(text=><p key={text}>{text}</p>)}</details>}{error?<p className="error-text" role="alert">{error}</p>:<>{!document&&<p className="plugin-loading" role="status">正在读取本机插件…</p>}<iframe ref={frame} title={plugin.name+' · '+panel.title} src="/plugin-frame.html" sandbox="allow-scripts allow-forms allow-modals" referrerPolicy="no-referrer" style={{visibility:document?'visible':'hidden'}}/></>}</section>;
}

export default function Plugins({call,subscribe,capability,online,threadId,theme,onMode,mode}){
 const [plugins,setPlugins]=useState([]),[opened,setOpened]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{
  if(!online||capability?.state!=='ready')return;
  let disposed=false;setLoading(true);setError('');
  call('plugins',{action:'list'}).then(result=>{if(!disposed)setPlugins(result.plugins||[]);}).catch(e=>{if(!disposed)setError(e.message);}).finally(()=>{if(!disposed)setLoading(false);});return()=>{disposed=true;};
 },[call,online,capability,revision]);
 useEffect(()=>subscribe(event=>{if(event.method==='webPlugins/changed')setRevision(v=>v+1);}),[subscribe]);
 useEffect(()=>{setOpened(null);},[threadId,online]);
 return <section className="plugins-dialog" aria-label="Forge 插件">
  <header className="plugins-heading"><div><h2>Forge 插件</h2><p>使用本机已注册到网页的插件</p></div></header>
  {!online?<p role="status">等待本机 Codex 连接。</p>:capability?.state!=='ready'?<p role="status">{capability?.reason||'请将本机 Forge 升级到支持网页插件的 API 7 版本，并重新启用网页聊天。'}</p>:opened?<PluginPanel key={opened.plugin.id+':'+opened.panel.id+':'+threadId} {...opened} call={call} subscribe={subscribe} theme={theme} threadId={threadId} onMode={onMode} mode={mode} onClose={()=>setOpened(null)}/>:<div className="plugins-list">{error&&<p className="error-text" role="alert">{error}</p>}<button className="plugins-refresh" onClick={()=>setRevision(v=>v+1)} disabled={loading}>{loading?'正在读取…':'刷新插件'}</button>{plugins.map(plugin=><article className="web-plugin-card" key={plugin.id}><div><h3>{plugin.name}</h3><small>{plugin.version} · {plugin.enabled?'已启用':'未启用'}</small></div>{plugin.reasons?.map(reason=><p key={reason}>{reason}</p>)}{!plugin.reviewed&&<p>请先在桌面审阅并启用此插件。</p>}<div className="plugin-panel-buttons">{plugin.panels.map(panel=><button key={panel.id} disabled={!plugin.enabled||!plugin.reviewed} onClick={()=>setOpened({plugin,panel})}>{panel.title} ↗</button>)}</div></article>)}{!loading&&!plugins.length&&<p>还没有注册到网页的插件。</p>}</div>}
 </section>;
}
