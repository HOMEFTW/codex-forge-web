import React,{useEffect,useState} from 'react';
import {applyReadState} from './read-state.js';
import Plugins from './Plugins.jsx';
import {loadThreadPage} from './thread-list.js';
import {agentInfo,threadTitle,threadTree,threadPreview} from './subagents.js';
import {statusText} from './render-data.js';
import './right-sidebar.css';

function Subagents({call,subscribe,selected,online,apiVersion,activity,onOpenThread}){
 const [threads,setThreads]=useState([]),[cursor,setCursor]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 const id=selected?.id,parent=agentInfo(selected)?.parentId;
 useEffect(()=>{
  setThreads([]);setCursor(null);setError('');
 },[id]);
 useEffect(()=>{
  if(!id||!online||apiVersion<7)return;
  let disposed=false;setBusy(true);
  loadThreadPage(call,{ancestorThreadId:id}).then(result=>{if(!disposed){setThreads(activity.apply(result.data));setCursor(result.nextCursor);setError('');}}).catch(e=>{if(!disposed)setError(e.message);}).finally(()=>{if(!disposed)setBusy(false);});
  return()=>{disposed=true;};
 },[id,online,apiVersion,revision,call,activity]);
 useEffect(()=>{
  let timer;const unsubscribe=subscribe(event=>{
   setThreads(previous=>activity.apply(event.method==='thread/readState/changed'?applyReadState(previous,event.params.threadId,event.params.readState):previous));
   if(event.method==='thread/started'||event.method==='thread/archived'||event.method==='thread/unarchived'||event.method==='thread/name/updated'||event.method.startsWith('item/')&&['collabAgentToolCall','subAgentActivity'].includes(event.params?.item?.type)){
    clearTimeout(timer);timer=setTimeout(()=>setRevision(v=>v+1),450);
   }
  });return()=>{clearTimeout(timer);unsubscribe();};
 },[subscribe,activity]);
 const more=async()=>{setBusy(true);try{const page=await loadThreadPage(call,{ancestorThreadId:id},cursor);setThreads(previous=>activity.apply([...previous,...page.data.filter(t=>!previous.some(p=>p.id===t.id))]));setCursor(page.nextCursor);}catch(e){setError(e.message);}finally{setBusy(false);}};
 return <section className="subagents-panel"><header><h2>子代理</h2><button onClick={()=>setRevision(v=>v+1)} disabled={!id||!online||busy} aria-label="刷新子代理">↻</button></header>{!id?<p>打开一个会话，查看它派出的子代理。</p>:<><p>「{threadTitle(selected)}」的子代理</p>{parent&&<button className="parent-thread" onClick={()=>onOpenThread(parent)}>↑ 返回主会话</button>}{!online?<p role="status">等待本机连接。</p>:apiVersion<7?<p>请更新到配套的 Forge API 7 客户端后查看完整子代理列表。</p>:<>{error&&<p className="error-text" role="alert">{error}</p>}{threadTree(threads).map(({thread,depth})=><button className="subagent-entry" key={thread.id} style={{'--agent-depth':Math.min(depth,4)}} onClick={()=>onOpenThread(thread.id)}><div><strong>{threadTitle(thread)}{thread.readState?.firstUnread&&<i className="thread-unread" aria-label="未读"/>}</strong><span>{thread.status?.type==='active'&&<i className="running-dot" aria-label="正在运行"/>}{statusText(thread.status?.type)}</span></div><small>{agentInfo(thread)?.role||'子代理'}{thread.archived?' · 已归档':''}</small>{thread.preview&&<p>{threadPreview(thread).slice(0,180)}</p>}<span>查看会话 ↗</span></button>)}{busy&&<p role="status">正在读取子代理…</p>}{!busy&&!error&&!threads.length&&<p>这个会话暂时没有子代理。</p>}{cursor&&<button className="load-more" onClick={more} disabled={busy}>加载更多子代理</button>}</>}</>}</section>;
}

export default function RightSidebar({tab,onTab,onClose,call,subscribePlugins,subscribeThreads,capability,online,selected,theme,pluginEpoch,apiVersion,activity,onOpenThread,onOpenAgentRoom}){
 const [widthMode,setWidthMode]=useState('normal');
 const widths=['normal','wide','full'],labels={normal:'加宽右侧栏',wide:'展开至会话列表旁',full:'恢复普通宽度'};
 const openThread=id=>{if(widthMode==='full')setWidthMode('normal');onOpenThread(id);};
 return <><div className="right-sidebar-backdrop" onClick={onClose}/><aside className={'right-sidebar '+widthMode} aria-label="会话侧栏"><header className="right-sidebar-tabs"><div role="tablist" aria-label="侧栏内容"><button role="tab" aria-selected={tab==='agents'} onClick={()=>onTab('agents')}>子代理</button><button role="tab" aria-selected={tab==='plugins'} onClick={()=>onTab('plugins')}>插件</button></div><button className="right-sidebar-expand" aria-label={labels[widthMode]} title={labels[widthMode]} onClick={()=>setWidthMode(value=>widths[(widths.indexOf(value)+1)%widths.length])}>⛶</button><button aria-label="收起右侧栏" onClick={onClose}>×</button></header>{tab==='plugins'?<Plugins key={pluginEpoch} call={call} subscribe={subscribePlugins} capability={capability} online={online} threadId={selected?.id} theme={theme} mode={widthMode==='normal'?'right':'expanded'} onMode={mode=>setWidthMode(mode==='expanded'?'wide':'normal')} onOpenAgentRoom={onOpenAgentRoom}/>:<Subagents key={selected?.id||'new'} call={call} subscribe={subscribeThreads} selected={selected} online={online} apiVersion={apiVersion} activity={activity} onOpenThread={openThread}/>}</aside></>;
}
