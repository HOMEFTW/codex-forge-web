import React, {useState,useEffect,useRef,useCallback,useMemo} from 'react';
import {createRoot} from 'react-dom/client';
import {ChatClient} from './client.js';
import {mergeItems,applyEvent,loadHistoryPage} from './history.js';
import {loadThreadPage} from './thread-list.js';
import Approval,{ApprovalAvailability} from './Approval.jsx';
import PasswordSettings from './PasswordSettings.jsx';
import TranscriptItem from './TranscriptItem.jsx';
import {searchResults} from './render-data.js';
import './app.css';
import './modules.css';

const glyphs = {menu:'M4 5h16M4 12h16M4 19h16',sidebar:'M4 3h16v18H4zM9 3v18',new:'M14 4l6 6M5 19l4-1L21 6l-4-4L5 14z',search:'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',folder:'M3 6h7l2 3h9v11H3z',plus:'M12 4v16M4 12h16',arrow:'M12 20V4M5 11l7-7 7 7',down:'M6 9l6 6 6-6',check:'M5 12l4 4L19 6',close:'M6 6l12 12M18 6L6 18',settings:'M9 3h6l1 4 4 2v6l-4 2-1 4H9l-1-4-4-2V9l4-2zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',home:'M3 11l9-8 9 8v10h-6v-7H9v7H3z',archive:'M4 8h16v13H4zM3 3h18v5H3zM9 12h6',refresh:'M20 7a8 8 0 1 0 1 8M20 2v6h-6',copy:'M8 8h13v13H8zM16 8V3H3v13h5',stop:'M6 6h12v12H6z',bolt:'M13 2L4 14h7l-1 8 10-13h-7z',computer:'M3 3h18v14H3zM8 21h8M12 17v4',shield:'M12 2l8 4v6c0 6-8 10-8 10S4 18 4 12V6z',code:'M8 5l-6 7 6 7M16 5l6 7-6 7',more:'M5 12h.01M12 12h.01M19 12h.01',back:'M15 5l-7 7 7 7',logout:'M9 4H3v16h6M13 7l5 5-5 5M8 12h12',paperclip:'M8 12l7-7a4 4 0 0 1 6 6L10 22a6 6 0 0 1-8-8L13 3M6 15l10-10',chat:'M3 3h18v14H9l-6 4z',moon:'M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10',sun:'M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0'};
function Icon({name,size=18,...props}) { return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={glyphs[name] || glyphs.chat}/></svg>; }
const effortLabels = {none:'无',minimal:'最小',low:'低',medium:'中',high:'高',xhigh:'极高',max:'最高',ultra:'Ultra'};
const tierLabels = {default:'标准',standard:'标准',fast:'Fast',priority:'Fast',ultrafast:'Ultrafast'};
const titleOf = thread => thread?.name || thread?.title || thread?.preview?.split('\n')[0]?.slice(0,80) || '新聊天';
const shortPath = value => value?.split(/[\\/]/).filter(Boolean).at(-1) || '选择项目';
const projectPath = project => project?.roots?.[0]?.path || project?.path || project?.cwd;
const pendingThread = request => request.params?.threadId || request.threadId;
function Login({onLogin,notice}) {
 const[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 return <main className="login"><div className="login-card"><div className="codex-logo">›_</div><h1>连接你的 Codex</h1><p>随时继续，本机上的每一段聊天。</p>{notice&&<p className="login-notice" role="status">{notice}</p>}<form onSubmit={async e=>{e.preventDefault();setBusy(true);try{const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});const v=await r.json();if(!r.ok)throw Error(v.error);onLogin();}catch(e){setError(e.message);}finally{setBusy(false);}}}><label htmlFor="password">访问口令</label><input id="password" autoFocus type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/><button className="primary" disabled={busy}>{busy?'正在连接…':'继续'}<Icon name="arrow" size={16}/></button>{error&&<p className="error-text" role="alert">{error}</p>}</form><small>Codex Forge · 网页聊天</small></div></main>;
}
function App() {
 const[loginNotice,setLoginNotice]=useState('');
 const[auth,setAuth]=useState(null),[connection,setConnection]=useState({connected:false,online:false}),[threads,setThreads]=useState([]),[listCursor,setListCursor]=useState(null),[projects,setProjects]=useState([]),[project,setProject]=useState(null),[models,setModels]=useState([]),[boot,setBoot]=useState(null),[selected,setSelected]=useState(null),[items,setItems]=useState([]),[historyCursor,setHistoryCursor]=useState(null),[activeTurn,setActiveTurn]=useState(null),[approvals,setApprovals]=useState([]),[draft,setDraft]=useState(''),[attachments,setAttachments]=useState([]),[model,setModel]=useState(''),[effort,setEffort]=useState('medium'),[tier,setTier]=useState('default'),[mode,setMode]=useState('default'),[cwd,setCwd]=useState(''),[query,setQuery]=useState(''),[archived,setArchived]=useState(false),[loading,setLoading]=useState(false),[sending,setSending]=useState(false),[error,setError]=useState(''),[popover,setPopover]=useState(null),[sidebar,setSidebar]=useState(true),[settings,setSettings]=useState(false),[theme,setTheme]=useState(localStorage.getItem('forge-web-theme')||'dark'),[usage,setUsage]=useState(null),[pinned,setPinned]=useState(()=>JSON.parse(localStorage.getItem('forge-web-pinned')||'[]'));
 const draftsRef=useRef(new Map()),newChatRef=useRef(),clientRef=useRef(),selectedRef=useRef(null),listVersion=useRef(0),selectionVersion=useRef(0),endRef=useRef(),scrollRef=useRef(),autoScroll=useRef(true),inputRef=useRef(),uploadRef=useRef(),refreshTimer=useRef(),onlineRef=useRef(false);
 const call=useCallback((method,params)=>clientRef.current.call(method,params),[]);
 const report=fn=>Promise.resolve().then(fn).catch(e=>setError(e.message));
 useEffect(()=>{fetch('/api/session').then(r=>r.json()).then(v=>setAuth(v.authenticated)).catch(()=>setAuth(false));},[]);
 useEffect(()=>{document.documentElement.dataset.theme=theme;document.querySelector('meta[name=theme-color]')?.setAttribute('content',theme==='light'?'#ffffff':'#181818');localStorage.setItem('forge-web-theme',theme);},[theme]);
 const reloadPending=useCallback(async()=>{const p=await call('pending');setApprovals(p.requests||[]);},[call]);
 const reloadHistory=useCallback(async(threadId,more=false,cursor=null)=>{
   const version=selectionVersion.current;
   const result=await loadHistoryPage(call,threadId,cursor);
   if(selectedRef.current?.id!==threadId||version!==selectionVersion.current)return;
   setItems(previous=>mergeItems(more?previous:previous.filter(item=>item.synthetic&&result.items.some(entry=>(entry.turnId||entry.item?.turnId)===item.turnId)),result.items,more));setHistoryCursor(result.nextCursor||null);
 },[call]);
 const loadThreads=useCallback(async(more=false,cursor=null)=>{
   const version=++listVersion.current;
   const result=await loadThreadPage(call,{project,query,archived},cursor);
   if(version!==listVersion.current)return;
   setThreads(prev=>more?[...prev,...result.data.filter(t=>!prev.some(p=>p.id===t.id))]:result.data||[]);setListCursor(result.nextCursor||null);
 },[call,query,archived,project]);
 const loadThreadsRef=useRef(loadThreads);loadThreadsRef.current=loadThreads;
 const initialize=useCallback(async()=>{
   const allPages=async method=>{let cursor=null,data=[];do{const page=await call(method,{limit:100,...(cursor?{cursor}:{})});data.push(...(page.data||[]));cursor=page.nextCursor;}while(cursor);return {data};};
   const [b,m,p]=await Promise.all([call('bootstrap'),allPages('model/list'),allPages('project/list')]);
   setBoot(b);setModels(m.data||[]);setProjects(p.data||p.projects||[]);
   const defaultModel=b.defaults?.model||m.data?.find(x=>x.isDefault)?.model||m.data?.[0]?.model||'';
   setModel(prev=>prev||defaultModel);setEffort(prev=>selectedRef.current?prev:b.defaults?.effort||prev);setCwd(prev=>prev||b.defaults?.cwd||'');
   if(!selectedRef.current)setTier(b.defaults?.serviceTier||'default');
   await Promise.all([loadThreadsRef.current(),reloadPending()]);
   if(selectedRef.current)await reloadHistory(selectedRef.current.id);
 },[call,reloadHistory,reloadPending]);
 const initializeRef=useRef(initialize);initializeRef.current=initialize;
 useEffect(()=>{
  if(!auth)return;
  const client=new ChatClient(state=>{if(state.authenticated===false)setAuth(false);setConnection(prev=>({...prev,...state}));if('online'in state){const was=onlineRef.current;onlineRef.current=state.online;if(state.online&&!was)report(()=>initializeRef.current());}},message=>{
   if(message.type==='reset'){report(()=>initializeRef.current());return;}
   const event=message.event;if(!event)return;const p=event.params||{};
   if(event.method==='server/request')setApprovals(prev=>[...prev.filter(x=>x.id!==p.id),p]);
   if(event.method==='serverRequest/resolved')report(reloadPending);
   const id=p.threadId||p.thread?.id;
   if(id===selectedRef.current?.id){
    setItems(prev=>applyEvent(prev,event));
    if(event.method==='turn/started')setActiveTurn(p.turn?.id||p.turnId);
    if(event.method==='turn/completed'){setActiveTurn(null);if(p.turn?.error)setError(p.turn.error.message||'回合执行失败');report(()=>reloadHistory(id));}
    if(event.method==='thread/tokenUsage/updated')setUsage(p.tokenUsage);
    if(event.method==='thread/status/changed'&&p.status?.type==='idle')setActiveTurn(null);
   }
   if(['thread/started','thread/name/updated','turn/completed','thread/archived','thread/unarchived'].includes(event.method)){clearTimeout(refreshTimer.current);refreshTimer.current=setTimeout(()=>report(()=>loadThreadsRef.current()),450);}
  });clientRef.current=client;client.connect();
  return()=>{client.close();clearTimeout(refreshTimer.current);onlineRef.current=false;};
 },[auth]);
 useEffect(()=>{if(!connection.online)return;const timer=setTimeout(()=>report(()=>loadThreads()),180);return()=>clearTimeout(timer);},[query,archived,project]);
 useEffect(()=>{if(autoScroll.current)endRef.current?.scrollIntoView({behavior:'instant',block:'end'});},[items,activeTurn]);
 useEffect(()=>{const close=e=>{if(!e.target.closest('[data-popover]'))setPopover(null);};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[]);
 useEffect(()=>{const key=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();setSidebar(true);document.querySelector('#search')?.focus();}if((e.ctrlKey||e.metaKey)&&e.key==='n'){e.preventDefault();newChatRef.current();}if(e.key==='Escape'){setPopover(null);setSettings(false);} };document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);},[]);
 const saveDraft=()=>draftsRef.current.set(selectedRef.current?.id||'new',{draft,attachments});
 const restoreDraft=id=>{const saved=draftsRef.current.get(id);setDraft(saved?.draft||'');setAttachments(saved?.attachments||[]);};
 const selectThread=async thread=>{
   saveDraft();restoreDraft(thread.id);
   const version=++selectionVersion.current;selectedRef.current=thread;setSelected(thread);setItems([]);setHistoryCursor(null);setUsage(null);setActiveTurn(null);setLoading(true);setError('');autoScroll.current=true;
   if(innerWidth<760)setSidebar(false);
   try{const resume=await call('thread/resume',{threadId:thread.id,excludeTurns:true});if(version!==selectionVersion.current)return;
    const detail=resume.thread||thread;selectedRef.current={...thread,...detail};setSelected(selectedRef.current);setCwd(resume.cwd||detail.cwd||thread.cwd||'');setModel(resume.model||model);setEffort(resume.reasoningEffort||effort);setTier(resume.serviceTier||'default');
    const turns=await call('thread/turns/list',{threadId:thread.id,limit:1,itemsView:'summary',sortDirection:'desc'});if(version!==selectionVersion.current)return;const turn=turns.data?.[0];if(turn?.status==='inProgress')setActiveTurn(turn.id);
    await Promise.all([reloadHistory(thread.id),reloadPending()]);
   }catch(e){if(version===selectionVersion.current)setError(e.message);}finally{if(version===selectionVersion.current)setLoading(false);}
 };
 const newChat=()=>{saveDraft();restoreDraft('new');++selectionVersion.current;selectedRef.current=null;setSelected(null);setItems([]);setActiveTurn(null);setHistoryCursor(null);setUsage(null);setError('');setCwd(projectPath(project)||boot?.defaults?.cwd||'');if(innerWidth<760)setSidebar(false);inputRef.current?.focus();};
 newChatRef.current=newChat;
 const selectedModel=models.find(m=>(m.model||m.id)===model);
 const efforts=selectedModel?.supportedReasoningEfforts||[];
 const tiers=[{id:'default',name:'标准'},...(selectedModel?.serviceTiers?.length?selectedModel.serviceTiers:selectedModel?.additionalSpeedTiers?.map(id=>({id,name:tierLabels[id]||id}))||[])].filter((v,i,a)=>a.findIndex(x=>x.id===v.id)===i);
 const chooseModel=m=>{setModel(m.model||m.id);const supported=m.supportedReasoningEfforts||[];if(!supported.some(e=>e.reasoningEffort===effort))setEffort(m.defaultReasoningEffort||'medium');const allowed=m.serviceTiers?.map(t=>t.id)||m.additionalSpeedTiers||[];if(tier!=='default'&&!allowed.includes(tier))setTier(m.defaultServiceTier||'default');};
 const send=async()=>{
  if((!draft.trim()&&!attachments.length)||sending||!connection.online)return;
  setSending(true);setError('');const text=draft,files=[...attachments];draftsRef.current.delete(selectedRef.current?.id||'new');let target=selectedRef.current;
  try{
   if(!target){const result=await call('thread/start',{cwd:cwd||null,model:model||null,serviceTier:tier==='default'?null:tier,...(project?.id?{projectId:project.id}:{})});target=result.thread;selectedRef.current=target;setSelected(target);++selectionVersion.current;}
   const input=[...(text.trim()?[{type:'text',text,text_elements:[]}]:[]),...files.map(f=>f.input)];
   const userId=crypto.randomUUID();setItems(prev=>[...prev,{id:'optimistic-'+userId,type:'userMessage',content:input,optimistic:true}]);setDraft('');setAttachments([]);autoScroll.current=true;
   if(activeTurn){await call('turn/steer',{threadId:target.id,expectedTurnId:activeTurn,input});}
   else{const params={threadId:target.id,input,model,effort,serviceTier:tier==='default'?null:tier,serviceTierForTurn:tier,clientUserMessageId:userId,collaborationMode:{mode,settings:{model,reasoning_effort:effort,developer_instructions:null}}};const r=await call('turn/start',params);setActiveTurn(r.turn?.id||null);}
   report(()=>loadThreadsRef.current());
  }catch(e){setError(e.message);setDraft(prev=>prev||text);setAttachments(prev=>prev.length?prev:files);setItems(prev=>prev.filter(i=>!i.optimistic));}finally{setSending(false);}
 };
 const onFiles=async files=>{try{const added=[];for(const file of files){if(file.size>600000)throw Error('每个附件请控制在 600 KB 内，以便通过客户端插件通道。');if(file.type.startsWith('image/')){const url=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});added.push({name:file.name,input:{type:'image',url}});}else{const text=await file.text();if(text.includes('\0'))throw Error('目前支持图片和文本附件');added.push({name:file.name,input:{type:'text',text:`附件：${file.name}\n\n${text}`,text_elements:[]}});}}setAttachments(prev=>{const next=[...prev,...added];if(JSON.stringify(next).length>800000){setError('本次附件总量超过 800 KB，请分次发送。');return prev;}return next;});}catch(e){setError(e.message);}};
 const readFile=async(item,reference,preview=false)=>{
  const threadId=selectedRef.current.id,chunks=[];let offset=0,result;
  do{result=await call('attachment/read',{threadId,turnId:item.turnId,itemId:item.id,reference,offset});chunks.push(Uint8Array.from(atob(result.data),c=>c.charCodeAt(0)));if(result.nextOffset<=offset&&result.nextOffset<result.size)throw Error('文件内容已变化，请重新打开');offset=result.nextOffset;}while(offset<result.size);
  const blob=new Blob(chunks,{type:result.mime}),url=URL.createObjectURL(blob);
  if(preview)return {url,name:result.name,mime:result.mime,text:()=>blob.text()};
  const a=document.createElement('a');a.href=url;a.download=result.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
 };
 const readItem=async item=>{const r=await call('thread/items/read',{threadId:selectedRef.current.id,turnId:item.turnId,itemIds:[item.id]});const entry=r.data?.find(e=>e.item.id===item.id);if(!entry)throw Error('未找到这条历史内容');return {...entry.item,turnId:entry.turnId,outputDeferred:false};};
 const respond=async params=>{await call('respond',params);await reloadPending();};
 const changeTitle=async()=>{const name=prompt('聊天名称',titleOf(selected));if(name?.trim()){await call('thread/name/set',{threadId:selected.id,name:name.trim()});setSelected(prev=>({...prev,name:name.trim()}));await loadThreadsRef.current();}setPopover(null);};
 const toggleArchive=async()=>{await call(archived?'thread/unarchive':'thread/archive',{threadId:selected.id});newChat();await loadThreadsRef.current();};
 const fork=async()=>{const result=await call('thread/fork',{threadId:selected.id});await loadThreadsRef.current();await selectThread(result.thread);setPopover(null);};
 const togglePin=id=>setPinned(prev=>{const next=prev.includes(id)?prev.filter(x=>x!==id):[...prev,id];localStorage.setItem('forge-web-pinned',JSON.stringify(next));return next;});
 const sources=useMemo(()=>searchResults(items.filter(x=>x.type==='webSearch').flatMap(x=>x.results||[])),[items]);
 const openThread=id=>report(async()=>{const result=await call('thread/read',{threadId:id,includeTurns:false});await selectThread(result.thread);});
 const composeReply=text=>{setDraft(previous=>previous?previous+'\n'+text:text);inputRef.current?.focus();};
 const themeToggle=<button className="theme-toggle" aria-label={theme==='dark'?'切换到白天模式':'切换到黑夜模式'} title={theme==='dark'?'白天模式':'黑夜模式'} onClick={()=>setTheme(theme==='dark'?'light':'dark')}><Icon name={theme==='dark'?'sun':'moon'} size={19}/></button>;
 const relevantApprovals=approvals.filter(r=>pendingThread(r)===selected?.id);
 if(auth===null)return <div className="loading-screen">正在连接…</div>;
 if(!auth)return <Login notice={loginNotice} onLogin={()=>{setLoginNotice('');setAuth(true);}}/>;
 return <div className={'app '+(sidebar?'sidebar-open':'sidebar-closed')}>
  <nav className="rail" aria-label="主导航"><button className="rail-home" aria-label="主页" onClick={newChat}><Icon name="home" size={22}/></button><button aria-label="搜索聊天" onClick={()=>{setSidebar(true);document.querySelector('#search')?.focus();}}><Icon name="search" size={21}/></button><button aria-label="归档聊天" className={archived?'active':''} onClick={()=>{setArchived(v=>!v);setSidebar(true);}}><Icon name="archive" size={21}/></button><div className="rail-bottom">{themeToggle}<button aria-label="设置" onClick={()=>setSettings(true)}><Icon name="settings" size={22}/></button></div></nav>
  {sidebar&&<><aside className="sidebar"><div className="brand-row"><button className="brand" onClick={newChat}>Codex <Icon name="down" size={14}/></button><button aria-label="收起侧栏" onClick={()=>setSidebar(false)}><Icon name="sidebar"/></button></div><button className="new-chat" onClick={newChat}><Icon name="new"/>新聊天 <kbd>Ctrl N</kbd></button><div className="search-box"><Icon name="search" size={16}/><input id="search" placeholder="搜索聊天" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button aria-label="清除搜索" onClick={()=>setQuery('')}><Icon name="close" size={14}/></button>}</div><div className="sidebar-scroll"><div className="section-label">项目<button aria-label="全部项目" onClick={()=>setProject(null)}><Icon name="folder" size={14}/></button></div>{projects.length?projects.map(p=><button key={p.id} className={'project-row '+(project?.id===p.id?'selected':'')} onClick={()=>{setProject(project?.id===p.id?null:p);setCwd(projectPath(p)||cwd);}}><Icon name="folder" size={16}/><span>{p.name||p.title||shortPath(p.path)}</span></button>):<p className="empty-project">{boot?'没有项目':'正在载入…'}</p>}
   <div className="section-label">{archived?'已归档':project?'项目聊天':'最近'}<button title={archived?'返回最近聊天':'查看归档'} aria-label={archived?'返回最近聊天':'查看归档'} onClick={()=>setArchived(v=>!v)}><Icon name={archived?'back':'archive'} size={14}/></button></div>
   {[...threads].sort((a,b)=>Number(pinned.includes(b.id))-Number(pinned.includes(a.id))).map(thread=><button key={thread.id} className={'thread-row '+(selected?.id===thread.id?'selected':'')} onClick={()=>report(()=>selectThread(thread))} title={titleOf(thread)}><span>{pinned.includes(thread.id)&&<span className="pin">◇ </span>}{titleOf(thread)}</span>{thread.status?.type==='active'&&<span className="running-dot"/>}{approvals.some(r=>pendingThread(r)===thread.id)&&<span className="attention-dot"/>}</button>)}{!threads.length&&boot&&<p className="empty-project">{query?'没有找到匹配的聊天':'这里还没有聊天'}</p>}{listCursor&&<button className="load-more" onClick={()=>report(()=>loadThreads(true,listCursor))}>加载更多聊天</button>}</div><div className="sidebar-footer"><span className={'connection-dot '+(connection.online?'online':'')}/><span>{connection.online?'本机已连接':connection.connected?'等待本机 Codex':'正在重新连接…'}</span><span className="mobile-theme">{themeToggle}</span><button className="mobile-settings" aria-label="设置" onClick={()=>setSettings(true)}><Icon name="settings" size={16}/></button><button aria-label="刷新列表" onClick={()=>report(initialize)}><Icon name="refresh" size={15}/></button></div></aside><div className="sidebar-backdrop" onClick={()=>setSidebar(false)}/></>}
  <main className="main"><header className="chat-header"><div className="chat-title">{!sidebar&&<button aria-label="打开侧栏" onClick={()=>setSidebar(true)}><Icon name="sidebar"/></button>}<span>{selected?titleOf(selected):''}</span>{selected&&<small>{shortPath(selected.cwd)}</small>}</div><div className="header-actions">{selected&&<button className="header-project" title={selected.cwd}><Icon name="folder" size={15}/>{shortPath(selected.cwd)}</button>}{selected&&<div data-popover className="menu-anchor"><button aria-label="聊天菜单" onClick={()=>setPopover(popover==='thread'?null:'thread')}><Icon name="more"/></button>{popover==='thread'&&<div className="popover thread-menu"><button onClick={()=>report(changeTitle)}>重命名</button><button onClick={()=>togglePin(selected.id)}>{pinned.includes(selected.id)?'取消置顶':'置顶此聊天'}</button><button onClick={()=>report(fork)}>从此聊天分支</button><button onClick={()=>report(toggleArchive)}>{archived?'恢复聊天':'归档聊天'}</button></div>}</div>}</div></header>
   {!connection.online&&<div className="offline-banner"><span className="connection-dot"/> {connection.connected?'请保持本机 Codex Forge 运行，并启用“网页聊天”插件。':'正在重新连接网页服务…'}</div>}
   {connection.online&&<ApprovalAvailability bootstrap={boot}/>}
   <div className="conversation" ref={scrollRef} onScroll={e=>{const el=e.currentTarget;autoScroll.current=el.scrollHeight-el.scrollTop-el.clientHeight<120;}}>
    {!selected?<div className="welcome"><div className="codex-logo">›_</div><h1>我们要构建什么？</h1></div>:<div className="transcript">{historyCursor&&<button className="load-history" onClick={()=>{autoScroll.current=false;report(()=>reloadHistory(selected.id,true,historyCursor));}}>加载更早的消息</button>}{loading&&<div className="history-loading">正在读取聊天…</div>}{items.filter(item=>item.type!=='turnDiff'||!items.some(other=>other.type==='fileChange'&&other.turnId===item.turnId)).map(item=><TranscriptItem key={selected.id+item.id} item={item} streaming={!!activeTurn&&item.turnId===activeTurn} onRead={readItem} onFile={readFile} onOpenThread={openThread} onCompose={composeReply} sources={sources}/>)}{activeTurn&&<div className="working"><span className="running-dot"/>正在处理<span className="working-pulse">…</span></div>}{relevantApprovals.map(r=><Approval key={r.id} request={r} onRespond={respond}/>)}<div ref={endRef}/></div>}
   </div>
   <div className="composer-area">{error&&<div className="error-banner" role="alert"><span>{error}</span><button aria-label="关闭错误" onClick={()=>setError('')}><Icon name="close" size={15}/></button></div>}<div className="composer-wrap"><div className="environment-row"><span><Icon name="computer" size={16}/>此计算机</span><button title={cwd} onClick={()=>setPopover(popover==='cwd'?null:'cwd')} data-popover><Icon name="folder" size={15}/><span>{shortPath(cwd)}</span></button>{popover==='cwd'&&<div className="popover cwd-popover" data-popover><label>本机工作目录<input value={cwd} disabled={!!selected} placeholder="D:\Code" onChange={e=>setCwd(e.target.value)}/></label><small>{selected?'当前聊天的工作目录':'新聊天将在这个目录中工作'}</small></div>}</div><div className="composer" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();report(()=>onFiles(e.dataTransfer.files));}}>{attachments.length>0&&<div className="attachments">{attachments.map((f,i)=><span key={i}><Icon name="paperclip" size={14}/>{f.name}<button aria-label={'移除 '+f.name} onClick={()=>setAttachments(prev=>prev.filter((_,j)=>j!==i))}><Icon name="close" size={12}/></button></span>)}</div>}
    <textarea ref={inputRef} aria-label="消息" placeholder={activeTurn?'追加指令…':'随心输入'} value={draft} rows={2} onChange={e=>{setDraft(e.target.value);e.target.style.height='auto';e.target.style.height=Math.min(e.target.scrollHeight,240)+'px';}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}} onPaste={e=>{const images=[...e.clipboardData.files];if(images.length){e.preventDefault();report(()=>onFiles(images));}}}/>
    <div className="composer-toolbar"><div className="composer-left"><input ref={uploadRef} type="file" multiple hidden accept="image/*,.txt,.md,.json,.csv,.log,.js,.ts,.py,.java,.cpp,.c,.html,.css,.xml,.yaml,.yml" onChange={e=>{const files=[...e.target.files];report(()=>onFiles(files));e.target.value='';}}/><button title="添加照片和文件" aria-label="添加附件" onClick={()=>uploadRef.current.click()}><Icon name="plus" size={21}/></button><div className="menu-anchor" data-popover><button className="mode-button" aria-label={mode==='plan'?'计划模式':'Codex 模式'} onClick={()=>setPopover(popover==='mode'?null:'mode')}><Icon name={mode==='plan'?'new':'shield'} size={17}/><span>{mode==='plan'?'计划':'Codex'}</span><Icon name="down" size={12}/></button>{popover==='mode'&&<div className="popover mode-menu">{[['default','Codex','执行任务并完成修改'],['plan','计划','先讨论并制定计划']].map(([id,name,desc])=><button className={mode===id?'chosen':''} key={id} onClick={()=>{setMode(id);setPopover(null);}}><span><strong>{name}</strong><small>{desc}</small></span>{mode===id&&<Icon name="check" size={16}/>}</button>)}</div>}</div></div><div className="composer-right"><div className="menu-anchor" data-popover><button className="model-button" onClick={()=>setPopover(popover==='model'?null:'model')}><span>{selectedModel?.displayName||model||'选择模型'}</span><span className="effort-label">{effortLabels[effort]||effort}</span>{tier!=='default'&&<Icon name="bolt" size={14}/>}<Icon name="down" size={12}/></button>{popover==='model'&&<div className="popover model-menu"><div className="menu-label">模型</div>{models.filter(m=>!m.hidden).map(m=><button key={m.id} className={'model-option '+((m.model||m.id)===model?'chosen':'')} onClick={()=>chooseModel(m)}><span><strong>{m.displayName||m.model}</strong><small>{m.description}</small></span>{(m.model||m.id)===model&&<Icon name="check" size={16}/>}</button>)}<div className="menu-divider"/><div className="menu-label">思考强度</div><div className="segmented">{efforts.map(e=><button key={e.reasoningEffort} className={effort===e.reasoningEffort?'chosen':''} onClick={()=>setEffort(e.reasoningEffort)} title={e.description}>{effortLabels[e.reasoningEffort]||e.reasoningEffort}</button>)}</div><div className="menu-label">速度</div><div className="speed-options">{tiers.map(t=><button key={t.id} className={tier===t.id?'chosen':''} onClick={()=>setTier(t.id)}><Icon name={t.id==='default'?'chat':'bolt'} size={15}/>{tierLabels[t.id]||t.name}{tier===t.id&&<Icon name="check" size={14}/>}</button>)}</div></div>}</div>{activeTurn&&!draft.trim()&&!attachments.length?<button className="send-button stop-button" title="停止" aria-label="停止" onClick={()=>report(()=>call('turn/interrupt',{threadId:selected.id,turnId:activeTurn}))}><Icon name="stop" size={17}/></button>:<button className="send-button" title={activeTurn?'追加指令':'发送'} aria-label={activeTurn?'追加指令':'发送'} disabled={sending||!connection.online||(!draft.trim()&&!attachments.length)} onClick={()=>void send()}><Icon name="arrow" size={20}/></button>}</div></div></div></div><div className="composer-footer"><span><Icon name="shield" size={12}/>本机权限</span>{usage&&<span title={JSON.stringify(usage)}>上下文 {Math.round((usage.last?.totalTokens||usage.total?.totalTokens||0)/1000)}k{usage.modelContextWindow?' / '+Math.round(usage.modelContextWindow/1000)+'k':''}</span>}<span>Enter 发送 · Shift Enter 换行</span></div></div>
  </main>
  {settings&&<div className="modal-backdrop" onClick={()=>setSettings(false)}><section className="settings-modal" role="dialog" aria-modal="true" aria-label="设置" onClick={e=>e.stopPropagation()}><header><h2>设置</h2><button aria-label="关闭设置" onClick={()=>setSettings(false)}><Icon name="close"/></button></header><label>外观<select value={theme} onChange={e=>setTheme(e.target.value)}><option value="dark">黑夜</option><option value="light">白天</option></select></label><div className="settings-row">连接状态<strong>{connection.online?'本机在线':'本机离线'}</strong></div><div className="settings-row">客户端接口<strong>Forge API {boot?.apiVersion||6}</strong></div><p>模型、工具和会话由你的本机 Codex 客户端运行。</p><PasswordSettings onSaved={()=>{setLoginNotice("访问口令已修改，请使用新口令登录。");clientRef.current?.close();setSettings(false);setAuth(false);}}/><button className="logout" onClick={async()=>{await fetch('/api/logout',{method:'POST'});setAuth(false);setSettings(false);}}><Icon name="logout"/>退出网页登录</button></section></div>}
 </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
