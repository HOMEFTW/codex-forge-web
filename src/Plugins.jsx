import React,{useEffect,useRef,useState} from 'react';
import {readPluginDocument} from './plugin-resource.js';
import {allowsPanelEvent,handleLocalPanelRequest,localPanelCapabilities,panelCall,panelThemeEvent,roomApprovalTarget,roomLinkTarget} from './plugin-bridge.js';
import RoomApproval from './RoomApproval.jsx';
import './plugins.css';

const agentRoomPlugin={id:'forge.agent-room',name:'多智能体聊天室'},agentRoomPanel={id:'main',title:agentRoomPlugin.name};
function AgentRoomHeader({onClose,tools}){
 return <header><button onClick={onClose} aria-label="返回网页聊天" title="返回网页聊天">‹</button><strong>{agentRoomPlugin.name}</strong>{tools&&<div className="agent-room-nav-tools">{tools}</div>}</header>;
}

function PluginPanel({plugin,panel,threadId,call,subscribe,theme,onClose,onMode,mode,expanded,onExpand,nativeRoom=false,onRetry,tools}){
 const frame=useRef(),session=useRef(),[html,setHtml]=useState(null),[ready,setReady]=useState(false),[loaded,setLoaded]=useState(false),[error,setError]=useState(''),[limitations,setLimitations]=useState([]);
 const [approval,setApproval]=useState(null);
 const [link,setLink]=useState(null);
 const expandLabel=expanded?'恢复抽屉':'展开全屏';
 useEffect(()=>{
  const controller=new AbortController(),iframe=frame.current;let opened;
  void (async()=>{
   opened=await call('plugins',nativeRoom?{action:'room.open'}:{action:'open',pluginId:plugin.id,panelId:panel.id,threadId:threadId||null});
   if(controller.signal.aborted){await call('plugins',{action:'close',handle:opened.handle});return;}
   if(nativeRoom&&(!opened.nativeRoom||opened.pluginId!==agentRoomPlugin.id||opened.panelId!==agentRoomPanel.id||opened.bridge!=='sdk'))throw Error('本机未返回专用聊天室会话，请更新 Forge 客户端。');
   session.current=opened;setLimitations(opened.limitations||[]);
   const verified=await readPluginDocument(call,opened,controller.signal);
   if(!controller.signal.aborted)setHtml(verified);
  })().catch(e=>{if(!controller.signal.aborted)setError(nativeRoom&&!opened&&e.code==='INVALID_ARGUMENT'?'请更新本机 Forge，以使用网页聊天室工作区。':e.message);});
  return()=>{controller.abort();session.current=null;if(opened?.bridge==='sdk')iframe?.contentWindow?.postMessage({forgePluginEvent:{name:'dispose'}},'*');if(opened)void call('plugins',{action:'close',handle:opened.handle}).catch(()=>{});};
 },[plugin.id,panel.id,threadId,call,nativeRoom]);
 useEffect(()=>{
  const receive=async event=>{
   if(event.source!==frame.current?.contentWindow)return;
   const data=event.data,view=session.current;
   if(data?.type==='forge-web-plugin-ready'){setReady(true);return;}
   if(!view)return;
   const post=value=>frame.current?.contentWindow?.postMessage(value,'*');
   if(data?.type==='forge-web-plugin-loaded'){
    post({forgePluginEvent:{name:'context.changed',value:view.context}});
    setLoaded(true);return;
   }
   const href=roomLinkTarget(view,data);
   if(href){setLink(href);return;}
   const target=roomApprovalTarget(view,data);
   if(target){setApproval(current=>current||target);return;}
   const request=view.bridge==='fastCanvas'?data?.fastCanvasRequest:data?.forgePluginRequest;
   if(!request||!Number.isSafeInteger(request.id)||typeof request.method!=='string')return;
   const reply=(result,error)=>post(view.bridge==='fastCanvas'?{fastCanvasReply:request.id,result,...error?{error:error.message,code:error.code}: {}}:{forgePluginReply:{id:request.id,result,...error?{error:{message:error.message,code:error.code||'REQUEST_FAILED'}}:{}}});
   try{
    if(handleLocalPanelRequest(view,request,{reply,close:onClose,mode:onMode}))return;
    let result=await call('plugins',panelCall(view,request));
    if(view.bridge==='sdk'&&request.method==='capabilities.get')result=localPanelCapabilities(result,view);
    if(session.current===view)reply(view.bridge==='fastCanvas'&&request.method==='bootstrap'?{...result,panel:{...result.panel,mode}}:result);
   }catch(e){if(session.current===view)reply(null,e);}
  };
  window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
 },[call,onClose,onMode,mode]);
 useEffect(()=>{if(ready&&html)frame.current?.contentWindow?.postMessage({type:'forge-web-plugin-load',html},'*');},[ready,html]);
 useEffect(()=>{
  if(!loaded||session.current?.bridge!=='sdk')return;
  // Read the tokens after App applies the theme to the document root.
  const task=requestAnimationFrame(()=>frame.current?.contentWindow?.postMessage(panelThemeEvent(theme,getComputedStyle(document.documentElement)),'*'));
  return()=>cancelAnimationFrame(task);
 },[loaded,theme]);
 useEffect(()=>subscribe(event=>{
  const view=session.current,p=event.params;if(!view||p?.handle!==view.handle)return;
  if(event.method==='webPlugins/invalidated'){session.current=null;setHtml(null);setApproval(null);setError(p.reason||'插件状态已变化，请重新打开');}
  if(event.method==='webPlugins/event'&&allowsPanelEvent(view,p.event))frame.current?.contentWindow?.postMessage(view.bridge==='fastCanvas'?{fastCanvasEvent:p.event}:{forgePluginEvent:p.event},'*');
 }),[subscribe]);
 return <section className="web-plugin-panel">
  {nativeRoom?<AgentRoomHeader onClose={onClose} tools={tools}/>:<header><button onClick={onClose} aria-label="返回插件列表">‹</button><strong>{plugin.name===panel.title?panel.title:`${plugin.name} · ${panel.title}`}</strong><div className="web-plugin-actions"><button className="web-plugin-expand" onClick={onExpand} aria-label={expandLabel} aria-pressed={expanded} title={expandLabel}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={expanded?'M4 14h6v6m10-10h-6V4m0 6 7-7M3 21l7-7':'M15 3h6v6M9 21H3v-6m18-12-7 7M3 21l7-7'}/></svg></button><button onClick={onClose} aria-label="关闭插件页面">×</button></div></header>}
  {limitations.length>0&&<details className="plugin-limitations"><summary>使用说明</summary>{limitations.map(text=><p key={text}>{text}</p>)}</details>}
  {error?<p className="error-text" role="alert">{error}{nativeRoom&&<> <button onClick={onRetry}>重试</button></>}</p>:<>
   {!html&&<p className="plugin-loading" role="status">{nativeRoom?'正在连接聊天室…':'正在读取本机插件…'}</p>}
   <iframe ref={frame} title={nativeRoom?agentRoomPlugin.name:plugin.name+' · '+panel.title} src="/plugin-frame.html" sandbox="allow-scripts allow-forms allow-modals" referrerPolicy="no-referrer" style={{visibility:html?'visible':'hidden'}}/>
  </>}
  {link&&!error&&<div className="room-link-preview" role="region" aria-label="外部链接">
   <span dir="ltr">{link}</span>
   <a href={link} target="_blank" rel="noopener noreferrer" onClick={()=>setLink(null)}>打开链接</a>
   <button type="button" onClick={()=>setLink(null)}>取消</button>
  </div>}
  {approval&&<RoomApproval target={approval} call={call} onClose={()=>setApproval(null)}/>}
 </section>;
}

export function AgentRoomView({call,subscribe,capability,online,theme,onClose,tools}){
 const [attempt,setAttempt]=useState(0);
 const reason=!online?'等待本机 Codex 连接。':capability?.state==='unavailable'?capability.reason||'请更新本机 Forge，并启用网页聊天。':!capability?'正在读取本机能力…':'';
 return <main className="agent-room-main" aria-label="多智能体聊天室工作区">
  {reason?<section className="web-plugin-panel"><AgentRoomHeader onClose={onClose} tools={tools}/><p className="plugin-loading" role="status">{reason}</p></section>:
   <PluginPanel key={attempt} plugin={agentRoomPlugin} panel={agentRoomPanel} nativeRoom call={call} subscribe={subscribe} theme={theme} onClose={onClose} onRetry={()=>setAttempt(value=>value+1)} tools={tools}/>}
 </main>;
}

export default function Plugins({call,subscribe,capability,online,threadId,theme,onMode,mode,onOpenAgentRoom}){
 const [plugins,setPlugins]=useState([]),[opened,setOpened]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 const [expanded,setExpanded]=useState(false);
 const closePanel=()=>{setOpened(null);setExpanded(false);};
 useEffect(()=>{
  if(!online||capability?.state!=='ready')return;
  let disposed=false;setLoading(true);setError('');
  call('plugins',{action:'list'}).then(result=>{if(!disposed)setPlugins(result.plugins||[]);}).catch(e=>{if(!disposed)setError(e.message);}).finally(()=>{if(!disposed)setLoading(false);});return()=>{disposed=true;};
 },[call,online,capability,revision]);
 useEffect(()=>subscribe(event=>{if(event.method==='webPlugins/changed')setRevision(v=>v+1);}),[subscribe]);
 useEffect(()=>{closePanel();},[threadId,online]);
 const active=!!opened&&online&&capability?.state==='ready';
 return <section className={'plugins-dialog'+(active?' plugins-dialog--active':'')+(active&&expanded?' plugins-dialog--expanded':'')} aria-label="Forge 插件">
  {!active&&<header className="plugins-heading"><div><h2>Forge 插件</h2><p>使用本机已注册到网页的插件</p></div></header>}
  {!online?<p role="status">等待本机 Codex 连接。</p>:capability?.state!=='ready'?<p role="status">{capability?.reason||'请将本机 Forge 升级到支持网页插件的 API 7 版本，并重新启用网页聊天。'}</p>:opened?<PluginPanel key={opened.plugin.id+':'+opened.panel.id+':'+threadId} {...opened} call={call} subscribe={subscribe} theme={theme} threadId={threadId} onMode={onMode} mode={mode} onClose={closePanel} expanded={expanded} onExpand={()=>setExpanded(v=>!v)}/>:<div className="plugins-list">{error&&<p className="error-text" role="alert">{error}</p>}<button className="plugins-refresh" onClick={()=>setRevision(v=>v+1)} disabled={loading}>{loading?'正在读取…':'刷新插件'}</button>{plugins.map(plugin=><article className="web-plugin-card" key={plugin.id}><div><h3>{plugin.name}</h3><small>{plugin.version} · {plugin.enabled?'已启用':'未启用'}</small></div>{plugin.reasons?.map(reason=><p key={reason}>{reason}</p>)}{!plugin.reviewed&&<p>请先在桌面审阅并启用此插件。</p>}<div className="plugin-panel-buttons">{plugin.panels.map(panel=><button key={panel.id} disabled={!plugin.enabled||!plugin.reviewed} onClick={()=>plugin.id===agentRoomPlugin.id&&panel.id===agentRoomPanel.id&&onOpenAgentRoom?onOpenAgentRoom():setOpened({plugin,panel})}>{panel.title} ↗</button>)}</div></article>)}{!loading&&!plugins.length&&<p>还没有注册到网页的插件。</p>}</div>}
 </section>;
}
