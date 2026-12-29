import React, {useState,useEffect,useRef,useCallback,useMemo} from 'react';
import {createRoot} from 'react-dom/client';
import {ChatClient,isApprovalUncertain} from './client.js';
import {PredictionClient} from './prediction.js';
import {mergeItems,applyEvent,loadHistoryPage,loadThreadSession,getThreadUsage,updateThreadUsage} from './history.js';
import {loadThreadPage} from './thread-list.js';
import {ThreadActivity} from './thread-activity.js';
import {ProjectList,ProjectDialog,projectPath,threadProject} from './Projects.jsx';
import {approvalTitle,reviewerOf} from './approval-mode.js';
import Approval,{ApprovalAvailability} from './Approval.jsx';
import PasswordSettings from './PasswordSettings.jsx';
import {useReadReceipt,applyReadState} from './read-state.js';
import {presentMessages} from './tool-echo.js';
import MessageRail from './MessageRail.jsx';
import './navigation.css';
import LocalFiles from './LocalFiles.jsx';
import FileTransfer from './FileTransfer.jsx';
import DesktopScreenshot from './DesktopScreenshot.jsx';
import RightSidebar from './RightSidebar.jsx';
import {AgentRoomView} from './Plugins.jsx';
import {agentInfo,threadTitle,mainThreads} from './subagents.js';
import {transferAttachment} from './transfer-client.js';
import Transcript from './Transcript.jsx';
import EditMessage from './EditMessage.jsx';
import {CopyButton} from './RichText.jsx';
import {useSlashMenu,commandInfo} from './SlashMenu.jsx';
import ModelOptions from './ModelOptions.jsx';
import {modelId,modelLabel,modelTiers,modelSettings} from './models.js';
import {searchResults} from './render-data.js';
import './app.css';
import './modules.css';

const glyphs = {
 plugins:'M5 3h4q1 0 1 1v5q0 1-1 1H4q-1 0-1-1V4q0-1 1-1h1ZM4 14h5q1 0 1 1v5q0 1-1 1H4q-1 0-1-1v-5q0-1 1-1Zm11 0h5q1 0 1 1v5q0 1-1 1h-5q-1 0-1-1v-5q0-1 1-1Zm2.5-11v7M14 6.5h7',
 agents:'M3 5.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0ZM5.5 8v7a3.5 3.5 0 0 0 3.5 3.5h7M8 5.5h8M16 5.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0ZM16 18.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Z',
 file:'M5 3h9l5 5v13H5zM14 3v6h5',camera:'M3 7h4l2-3h6l2 3h4v14H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',transfer:'M7 20V4M3 8l4-4 4 4M17 4v16M13 16l4 4 4-4',lock:'M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0v4M12 14v3',menu:'M4 5h16M4 12h16M4 19h16',sidebar:'M4 3h16v18H4zM9 3v18',new:'M14 4l6 6M5 19l4-1L21 6l-4-4L5 14z',search:'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',folder:'M3 6h7l2 3h9v11H3z',plus:'M12 4v16M4 12h16',arrow:'M12 20V4M5 11l7-7 7 7',down:'M6 9l6 6 6-6',check:'M5 12l4 4L19 6',close:'M6 6l12 12M18 6L6 18',settings:'M9 3h6l1 4 4 2v6l-4 2-1 4H9l-1-4-4-2V9l4-2zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',home:'M3 11l9-8 9 8v10h-6v-7H9v7H3z',archive:'M4 8h16v13H4zM3 3h18v5H3zM9 12h6',refresh:'M20 7a8 8 0 1 0 1 8M20 2v6h-6',copy:'M8 8h13v13H8zM16 8V3H3v13h5',stop:'M6 6h12v12H6z',bolt:'M13 2L4 14h7l-1 8 10-13h-7z',computer:'M3 3h18v14H3zM8 21h8M12 17v4',shield:'M12 2l8 4v6c0 6-8 10-8 10S4 18 4 12V6z',code:'M8 5l-6 7 6 7M16 5l6 7-6 7',more:'M5 12h.01M12 12h.01M19 12h.01',back:'M15 5l-7 7 7 7',logout:'M9 4H3v16h6M13 7l5 5-5 5M8 12h12',paperclip:'M8 12l7-7a4 4 0 0 1 6 6L10 22a6 6 0 0 1-8-8L13 3M6 15l10-10',chat:'M3 3h18v14H9l-6 4z',moon:'M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10',sun:'M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0'};
function Icon({name,size=18,...props}) { return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={glyphs[name] || glyphs.chat}/></svg>; }
const effortLabels = {none:'无',minimal:'最小',low:'低',medium:'中',high:'高',xhigh:'极高',max:'最高',ultra:'Ultra',persistent:'Persistent'};
const tierLabels = {default:'标准',standard:'标准',fast:'Fast',priority:'Fast',ultrafast:'Ultrafast'};
const titleOf = threadTitle;
const shortPath = value => value?.split(/[\\/]/).filter(Boolean).at(-1) || '选择项目';
const pendingThread = request => request.params?.threadId || request.threadId;
function Login({onLogin,notice,locked=false,locking=false,lockError=''}) {
 const[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 return <main className="login"><div className="login-card"><div className="codex-logo">{locked?<Icon name="lock" size={29}/>: '›_'}</div><h1>{locked?'网页已锁定':'连接你的 Codex'}</h1><p>{locked?'输入访问口令继续，本机任务仍会运行。':'随时继续，本机上的每一段聊天。'}</p>{notice&&<p className="login-notice" role="status">{notice}</p>}{lockError&&<p className="error-text" role="alert">{lockError}</p>}<form onSubmit={async e=>{e.preventDefault();if(locking)return;setBusy(true);setError('');try{const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});const v=await r.json();if(!r.ok)throw Error(v.error);onLogin();}catch(e){setError(e.message);}finally{setBusy(false);}}}><label htmlFor="password">访问口令</label><input id="password" autoFocus type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/><button className="primary" disabled={busy||locking}>{locking?'正在锁定…':busy?(locked?'正在解锁…':'正在连接…'):locked?'解锁':'继续'}<Icon name="arrow" size={16}/></button>{error&&<p className="error-text" role="alert">{error}</p>}</form><small>Codex Forge · 网页聊天</small></div></main>;
}
function App() {
 const[loginNotice,setLoginNotice]=useState('');
 const[locked,setLocked]=useState(()=>sessionStorage.getItem('forge-web-locked')==='1'),[locking,setLocking]=useState(()=>sessionStorage.getItem('forge-web-locked')==='1'),[lockError,setLockError]=useState('');
 const[auth,setAuth]=useState(null),[connection,setConnection]=useState({connected:false,online:false}),[threads,setThreads]=useState([]),[listCursor,setListCursor]=useState(null),[projects,setProjects]=useState([]),[project,setProject]=useState(null),[models,setModels]=useState([]),[boot,setBoot]=useState(null),[selected,setSelected]=useState(null),[items,setItems]=useState([]),[historyCursor,setHistoryCursor]=useState(null),[activeTurn,setActiveTurn]=useState(null),[approvals,setApprovals]=useState([]),[draft,setDraft]=useState(''),[attachments,setAttachments]=useState([]),[model,setModel]=useState(''),[effort,setEffort]=useState('medium'),[tier,setTier]=useState('default'),[mode,setMode]=useState('default'),[cwd,setCwd]=useState(''),[query,setQuery]=useState(''),[archived,setArchived]=useState(false),[loading,setLoading]=useState(false),[sending,setSending]=useState(false),[error,setError]=useState(''),[popover,setPopover]=useState(null),[sidebar,setSidebar]=useState(true),[settings,setSettings]=useState(false),[theme,setTheme]=useState(localStorage.getItem('forge-web-theme')||'dark'),[usage,setUsage]=useState(null),[pinned,setPinned]=useState(()=>JSON.parse(localStorage.getItem('forge-web-pinned')||'[]'));
 const [edit,setEdit]=useState(null);
 const draftsRef=useRef(new Map()),newChatRef=useRef(),clientRef=useRef(),selectedRef=useRef(null),listVersion=useRef(0),selectionVersion=useRef(0),endRef=useRef(),scrollRef=useRef(),autoScroll=useRef(true),inputRef=useRef(),uploadRef=useRef(),refreshTimer=useRef(),onlineRef=useRef(false);
 const [projectAction,setProjectAction]=useState(null);
 const projectsVersion=useRef(0);
 const usageByThread=useRef(new Map());
 const [filesOpen,setFilesOpen]=useState(false);
 const [transferOpen,setTransferOpen]=useState(false),[attaching,setAttaching]=useState(false);
 const [approvalSyncError,setApprovalSyncError]=useState(''),[approvalOutcomes,setApprovalOutcomes]=useState({});
 const approvalScope=useRef({epoch:null,revision:0,read:0,sequence:0});
 const approvalSubmissions=useRef(new Set());
 const [reviewer,setReviewer]=useState(''),[changingReviewer,setChangingReviewer]=useState(false);
 const tabTitle=approvalTitle(approvals,approvalOutcomes,auth&&connection.online);
 useEffect(()=>{document.title=tabTitle;return ()=>{document.title='Codex';};},[tabTitle]);
 const transferRef=useRef(),screenshotRef=useRef();
 const [screenshotOpen,setScreenshotOpen]=useState(false),[screenshotBusy,setScreenshotBusy]=useState(false);
 useEffect(()=>{if(!auth){setScreenshotOpen(false);setScreenshotBusy(false);}},[auth]);
 const [sidePanel,setSidePanel]=useState(null),[pluginEpoch,setPluginEpoch]=useState(0),[agentRoomOpen,setAgentRoomOpen]=useState(false);
 const pluginsOpen=sidePanel==='plugins',setPluginsOpen=open=>setSidePanel(open?'plugins':null);
 const threadListeners=useRef(new Set());
 const subscribeThreads=useCallback(listener=>{threadListeners.current.add(listener);return()=>threadListeners.current.delete(listener);},[]);
 const pluginListeners=useRef(new Set());
 const subscribePlugins=useCallback(listener=>{pluginListeners.current.add(listener);return()=>pluginListeners.current.delete(listener);},[]);
 const turnRevision=useRef(0);
 const threadActivity=useRef();if(!threadActivity.current)threadActivity.current=new ThreadActivity();
 const call=useCallback((method,params)=>clientRef.current.call(method,params),[]);
 const prepareUpload=useCallback(signal=>clientRef.current.prepareUpload(signal),[]);
 const [prediction,setPrediction]=useState(null),[visible,setVisible]=useState(!document.hidden),[composing,setComposing]=useState(false);
 const predictionRef=useRef();if(!predictionRef.current)predictionRef.current=new PredictionClient(call,setPrediction);
 const suspendPrediction=()=>predictionRef.current.context(null);
 const predictionCapability=boot?.promptPrediction;
 useEffect(()=>{
  const change=()=>{if(document.hidden)suspendPrediction();setVisible(!document.hidden);};
  document.addEventListener('visibilitychange',change);return()=>document.removeEventListener('visibilitychange',change);
 },[]);
 useEffect(()=>{
  const eligible=auth&&!locked&&connection.online&&visible&&!composing&&!draft&&!attachments.length&&!attaching&&!sending&&!loading&&!settings&&!transferOpen&&!pluginsOpen&&!agentRoomOpen&&!screenshotOpen&&predictionCapability?.version===1&&predictionCapability.state==='ready';
  predictionRef.current.context(eligible?selected?.id||null:null);
 },[auth,locked,connection.online,visible,composing,draft,attachments.length,attaching,sending,loading,settings,transferOpen,pluginsOpen,agentRoomOpen,screenshotOpen,selected?.id,predictionCapability]);
 useEffect(()=>{const el=inputRef.current;if(el){el.style.height='auto';el.style.height=Math.min(el.scrollHeight,240)+'px';}},[draft,auth,agentRoomOpen]);
 const acceptPrediction=async()=>{const text=await predictionRef.current.accept();if(text&&!inputRef.current?.value){setDraft(text);inputRef.current?.focus();}};
 const report=fn=>Promise.resolve().then(fn).catch(e=>setError(e.message));
 useEffect(()=>{if(locked){setAuth(false);return;}fetch('/api/session').then(r=>r.json()).then(v=>setAuth(v.authenticated)).catch(()=>setAuth(false));},[]);
 useEffect(()=>{
  if(!locked)return;
  let disposed=false;
  fetch('/api/logout',{method:'POST',signal:AbortSignal.timeout(10000)}).then(response=>{if(!response.ok)throw Error('退出登录失败');}).catch(()=>{if(!disposed)setLockError('页面已锁定，但服务器退出登录失败。请恢复连接后输入口令解锁。');}).finally(()=>{if(!disposed)setLocking(false);});
  return()=>{disposed=true;};
 },[locked]);
 useEffect(()=>{document.documentElement.dataset.theme=theme;document.querySelector('meta[name=theme-color]')?.setAttribute('content',theme==='light'?'#ffffff':'#181818');localStorage.setItem('forge-web-theme',theme);},[theme]);
 const retireApprovals=useCallback(isDone=>{
  const pending=approvalSubmissions.current;
  for(const id of pending)if(isDone(id))pending.delete(id);
  setApprovalOutcomes(prev=>Object.fromEntries(Object.entries(prev).filter(([id])=>!isDone(id))));
 },[]);
 const reloadPending=useCallback(async()=>{
  const scope=approvalScope.current, revision=scope.revision, read=++scope.read;
  const current=()=>approvalScope.current===scope&&scope.revision===revision&&scope.read===read;
  try{
   const p=await call('pending');
   if(!current()||(p.connectionEpoch&&scope.epoch&&p.connectionEpoch!==scope.epoch)||p.cursor<scope.sequence)return;
   if(p.approvalStatus)setBoot(prev=>prev?{...prev,approvalStatus:p.approvalStatus}:prev);
   if(Array.isArray(p.requests)&&p.authoritative!==false&&(!p.approvalStatus||p.approvalStatus.state==='ready')){
    const active=new Set(p.requests.map(r=>r.id));
    retireApprovals(id=>!active.has(id));
    setApprovals(p.requests);
    setApprovalSyncError('');
   }else{
    if(Array.isArray(p.requests)&&p.requests.length)setApprovals(prev=>[...new Map([...prev,...p.requests].map(item=>[item.id,item])).values()]);
    setApprovalSyncError(p.approvalStatus?.reason||'审批快照读取失败，请在桌面端核对');
   }
  }catch(e){
   if(current())setApprovalSyncError(e.message||'审批快照读取失败，请在桌面端核对');
  }
 },[call,retireApprovals]);
 const resetApprovalScope=useCallback(epoch=>{
  const previous=approvalScope.current;
  if(epoch&&previous.epoch===epoch)return;
  approvalScope.current={epoch,revision:0,read:0,sequence:0};
  approvalSubmissions.current.clear();
  setApprovals([]);setApprovalOutcomes({});
 },[]);
 const reloadActiveTurn=useCallback(async threadId=>{
   const version=selectionVersion.current,revision=turnRevision.current;
   const turns=await call('thread/turns/list',{threadId,limit:1,itemsView:'summary',sortDirection:'desc'});
   if(selectedRef.current?.id!==threadId||version!==selectionVersion.current||revision!==turnRevision.current)return;
   const turn=turns.data?.[0];setActiveTurn(turn?.status==='inProgress'?turn.id:null);
 },[call]);
 const canReadState=useRef(false);
 canReadState.current=!!boot?.methods?.includes('thread/readState/update');
 const setSeen=useReadReceipt({call,scrollRef,enabled:auth&&connection.online&&!agentRoomOpen&&!locked&&!settings&&!transferOpen&&!pluginsOpen&&!filesOpen,selected:selected?.id,ready:!loading&&!activeTurn,setThreads,refresh:()=>loadThreadsRef.current()});
 const presented=useMemo(()=>presentMessages(items,activeTurn),[items,activeTurn]);
 const reloadHistory=useCallback(async(threadId,more=false,cursor=null)=>{
   const version=selectionVersion.current;
   const receipt=!more&&canReadState.current?await call('thread/read',{threadId,includeTurns:false}).catch(()=>null):null;
   const result=await loadHistoryPage(call,threadId,cursor);
   if(selectedRef.current?.id!==threadId||version!==selectionVersion.current)return;
   if(!more)setSeen({threadId,state:receipt?.readState});
   setItems(previous=>mergeItems(more?previous:previous.filter(item=>item.synthetic&&result.items.some(entry=>(entry.turnId||entry.item?.turnId)===item.turnId)),result.items,more));setHistoryCursor(result.nextCursor||null);
 },[call]);
 const loadThreads=useCallback(async(more=false,cursor=null)=>{
   const version=++listVersion.current;
   let result;
   try{result=await loadThreadPage(call,{project,query,archived},cursor);}
   catch(e){if(version!==listVersion.current)return;throw e;}
   if(version!==listVersion.current)return;
   setThreads(prev=>threadActivity.current.apply(more?[...prev,...result.data.filter(t=>!prev.some(p=>p.id===t.id))]:result.data||[]));setListCursor(result.nextCursor||null);
 },[call,query,archived,project]);
 const loadThreadsRef=useRef(loadThreads);loadThreadsRef.current=loadThreads;
 const allPages=useCallback(async method=>{
  let cursor=null,data=[];
  do{const page=await call(method,{limit:100,...(cursor?{cursor}:{})});data.push(...(page.data||page.projects||[]));cursor=page.nextCursor;}while(cursor);
  return data;
 },[call]);
 const refreshProjects=useCallback(async()=>{
  const version=++projectsVersion.current;
  const data=await allPages('project/list');
  if(version!==projectsVersion.current)return;
  setProjects(data);
  setProject(prev=>prev?data.find(p=>p.id===prev.id)||null:null);
 },[allPages]);
 const updateMembership=useCallback(({threadId,projectId,projectDetached})=>{
  if(selectedRef.current?.id!==threadId)return;
  selectedRef.current={...selectedRef.current,projectId,projectDetached:!projectId&&!!projectDetached};
  setSelected(prev=>prev?.id===threadId?{...prev,projectId,projectDetached:!projectId&&!!projectDetached}:prev);
 },[]);
 const initialize=useCallback(async()=>{
   const scope=approvalScope.current,revision=scope.revision;
   const [b,models]=await Promise.all([call('bootstrap'),allPages('model/list'),refreshProjects()]);
   if(approvalScope.current!==scope||scope.revision!==revision)return;
   if(b.connectionEpoch&&b.connectionEpoch!==scope.epoch)resetApprovalScope(b.connectionEpoch);
   canReadState.current=!!b.methods?.includes('thread/readState/update');setBoot(b);setModels(models);
   const defaultModel=b.defaults?.model||modelId(models.find(x=>x.isDefault))||modelId(models[0])||'';
   setModel(prev=>prev||defaultModel);setEffort(prev=>selectedRef.current?prev:b.defaults?.effort||prev);setCwd(prev=>prev||b.defaults?.cwd||'');
   if(!selectedRef.current)setTier(b.defaults?.serviceTier||'default');
   void reloadPending();
   const threadId=selectedRef.current?.id;
   await Promise.all([loadThreadsRef.current(),...(threadId?[reloadHistory(threadId),reloadActiveTurn(threadId)]:[])]);
 },[call,allPages,refreshProjects,reloadHistory,reloadPending,reloadActiveTurn,resetApprovalScope]);
 const initializeRef=useRef(initialize);initializeRef.current=initialize;
 useEffect(()=>{
  if(!auth){resetApprovalScope(null);setProjectAction(null);return;}
  const client=new ChatClient(state=>{
   if(state.authenticated===false)setAuth(false);
   if(state.online===false){
    ++approvalScope.current.revision;
    setApprovalSyncError('正在等待桌面连接恢复');
    predictionRef.current.reset();threadActivity.current.reset();
   }
   setConnection(prev=>({...prev,...state}));
   if('online'in state){const was=onlineRef.current;onlineRef.current=state.online;if(state.online&&!was)report(()=>initializeRef.current());}
  },message=>{
   if(message.type==='reset'){
    if(message.connectionEpoch)resetApprovalScope(message.connectionEpoch);
    ++approvalScope.current.revision;
    setApprovalSyncError('正在同步审批状态');
    ++turnRevision.current;threadActivity.current.reset();predictionRef.current.reset();setPluginEpoch(v=>v+1);
    report(()=>initializeRef.current());return;
   }
   const event=message.event;if(!event)return;const p=event.params||{};
   if(event.method==='thread/settings/updated'&&p.threadId===selectedRef.current?.id){
    const next=reviewerOf(p.threadSettings);
    if(next)setReviewer(next);
   }
   if(event.method==='project/changed'){
    if(p.changeType==='deleted'){
     setProject(prev=>prev?.id===p.projectId?null:prev);
     if(selectedRef.current?.projectId===p.projectId)updateMembership({threadId:selectedRef.current.id,projectId:null});
    }
    report(refreshProjects);
    return;
   }
   if(event.method==='thread/project/updated'&&p.threadId===selectedRef.current?.id){
    // Clearing membership and deleting a project both emit null. Read the
    // connector's explicit removal flag instead of inferring it from the event.
    if(p.projectId)updateMembership(p);
    else report(async()=>{
     const {thread}=await call('thread/read',{threadId:p.threadId,includeTurns:false});
     if(thread)updateMembership({threadId:thread.id,projectId:thread.projectId,projectDetached:thread.projectDetached});
    });
   }
   if(event.method.startsWith('webPlugins/')){for(const listener of pluginListeners.current)listener(event);return;}
   if(event.method==='promptPrediction/update'){predictionRef.current.event(p);return;}
   if(event.method==='promptPrediction/status'){setBoot(prev=>({...prev,promptPrediction:p}));return;}
   if(['approval/status','server/request','serverRequest/resolved'].includes(event.method)) {
    approvalScope.current.sequence=Math.max(approvalScope.current.sequence,event.sequence||0);
   }
   if(event.method==='approval/status'){
    setBoot(prev=>prev?{...prev,approvalStatus:p}:prev);
    if(p.state==='ready')void reloadPending();
    else setApprovalSyncError(p.reason||'审批状态待确认，请在桌面端核对');
    return;
   }
   if(event.method==='thread/readState/changed'&&p.readState)setThreads(prev=>applyReadState(prev,p.threadId,p.readState));
   if(threadActivity.current.observe(event))setThreads(prev=>threadActivity.current.apply(prev));
   if(/^(thread|turn|item)\//.test(event.method))for(const listener of threadListeners.current)listener(event);
   if(event.method==='server/request')setApprovals(prev=>[...prev.filter(x=>x.id!==p.id),p]);
   if(event.method==='serverRequest/resolved'){
    retireApprovals(id=>id===p.requestId);
    setApprovals(prev=>prev.filter(item=>item.id!==p.requestId));
   }
   const id=p.threadId||p.thread?.id;
   if(event.method==='thread/tokenUsage/updated'){const value=updateThreadUsage(usageByThread.current,id,p.tokenUsage);if(id===selectedRef.current?.id)setUsage(value);}
   if(id===selectedRef.current?.id){
    setItems(prev=>applyEvent(prev,event));
    if(event.method==='turn/started'){++turnRevision.current;setActiveTurn(p.turn?.id||p.turnId);}
    if(event.method==='turn/completed'){++turnRevision.current;const completed=p.turn?.id||p.turnId;setActiveTurn(current=>!completed||current===completed?null:current);if(p.turn?.error)setError(p.turn.error.message||'回合执行失败');report(()=>reloadHistory(id));}
    if(event.method==='thread/status/changed'&&p.status?.type==='idle'){++turnRevision.current;setActiveTurn(null);}
   }
   if(['thread/started','thread/name/updated','thread/project/updated','turn/started','turn/completed','thread/status/changed','thread/archived','thread/unarchived'].includes(event.method)){clearTimeout(refreshTimer.current);refreshTimer.current=setTimeout(()=>report(()=>loadThreadsRef.current()),450);}
  });clientRef.current=client;client.connect();
  const wake=()=>{if(!document.hidden)client.wake();};
  document.addEventListener('visibilitychange',wake);
  window.addEventListener('online',wake);
  window.addEventListener('pageshow',wake);
  return()=>{
   document.removeEventListener('visibilitychange',wake);
   window.removeEventListener('online',wake);
   window.removeEventListener('pageshow',wake);
   suspendPrediction();predictionRef.current.reset();client.close();clearTimeout(refreshTimer.current);onlineRef.current=false;};
 },[auth]);
 useEffect(()=>{if(!connection.online)return;const timer=setTimeout(()=>report(()=>loadThreads()),180);return()=>clearTimeout(timer);},[query,archived,project]);
 useEffect(()=>{if(autoScroll.current)endRef.current?.scrollIntoView({behavior:'instant',block:'end'});},[items,activeTurn]);
 useEffect(()=>{const close=e=>{if(!e.target.closest('[data-popover]'))setPopover(null);};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[]);
 useEffect(()=>{if(!auth||locked)return;const key=e=>{if(!agentRoomOpen&&(e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();setSidebar(true);document.querySelector('#search')?.focus();}if(!agentRoomOpen&&(e.ctrlKey||e.metaKey)&&e.key==='n'){e.preventDefault();newChatRef.current();}if(e.key==='Escape'){setPopover(null);setSettings(false);} };document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);},[auth,locked,agentRoomOpen]);
 const [commandResult,setCommandResult]=useState(null);
 useEffect(()=>setCommandResult(null),[selected?.id]);
 const saveDraft=(clear=false)=>draftsRef.current.set(selectedRef.current?.id||'new',{draft:clear?'':draft,attachments});
 const restoreDraft=id=>{const saved=draftsRef.current.get(id);setDraft(saved?.draft||'');setAttachments(saved?.attachments||[]);};
 const selectThread=async (thread,clear=false)=>{
   suspendPrediction();
   saveDraft(clear);restoreDraft(thread.id);
   const version=++selectionVersion.current;selectedRef.current=thread;setSelected(thread);setSeen(null);setReviewer('');setItems([]);setHistoryCursor(null);setUsage(getThreadUsage(usageByThread.current,thread.id));setActiveTurn(null);setLoading(true);setError('');autoScroll.current=true;
   if(innerWidth<760)setSidebar(false);
   try{const resume=await loadThreadSession(call,thread);if(version!==selectionVersion.current)return;
    setReviewer(reviewerOf(resume));
    const detail=resume.thread||thread;selectedRef.current={...thread,...detail};setSelected(selectedRef.current);setCwd(resume.cwd||detail.cwd||thread.cwd||'');setModel(resume.model||model);setEffort(resume.reasoningEffort||effort);setTier(resume.serviceTier||'default');
    void reloadPending();
    await Promise.all([reloadActiveTurn(thread.id),reloadHistory(thread.id)]);
   }catch(e){if(version===selectionVersion.current)setError(e.message);}finally{if(version===selectionVersion.current)setLoading(false);}
 };
 const newChat=(clear=false)=>{suspendPrediction();saveDraft(clear===true);restoreDraft('new');++selectionVersion.current;selectedRef.current=null;setSelected(null);setItems([]);setActiveTurn(null);setHistoryCursor(null);setUsage(null);setError('');setCwd(projectPath(project)||boot?.defaults?.cwd||'');if(innerWidth<760)setSidebar(false);inputRef.current?.focus();};
 newChatRef.current=newChat;
 const selectedModel=models.find(m=>modelId(m)===model);
 const efforts=selectedModel?.supportedReasoningEfforts||[];
 const tiers=modelTiers(selectedModel);
 const chooseModel=m=>{const next=modelSettings(m,{effort,tier});setModel(next.model);setEffort(next.effort);setTier(next.tier);};
 const ensureThread=async()=>{
  if(selectedRef.current)return selectedRef.current;
  const version=selectionVersion.current;
  const created=await call('thread/start',{cwd:cwd||null,model:model||null,serviceTier:tier==='default'?null:tier,...(project?.id?{projectId:project.id}:{})});
  if(version!==selectionVersion.current)throw Error('聊天已切换，操作已取消');
  const {thread}=created;
  setReviewer(reviewerOf(created));
  selectedRef.current=thread;setSelected(thread);++selectionVersion.current;
  return thread;
 };
 const send=async({message=draft,sendMode=mode,goal=false}={})=>{
  if((!message.trim()&&!attachments.length)||sending||attaching||!connection.online)return;
  suspendPrediction();
  setSending(true);setError('');const text=message,files=[...attachments];draftsRef.current.delete(selectedRef.current?.id||'new');let target=selectedRef.current;
  try{
   target=await ensureThread();
   if(goal){
    await call('thread/goal/set',{threadId:target.id,objective:text,origin:'user'});
    if(selectedRef.current?.id!==target.id)return;
    setMode('default');
   }
   const input=[...(text.trim()?[{type:'text',text,text_elements:[]}]:[]),...files.map(f=>f.input)];
   const userId=crypto.randomUUID();setItems(prev=>[...prev,{id:'optimistic-'+userId,type:'userMessage',content:input,optimistic:true}]);setDraft('');setAttachments([]);autoScroll.current=true;
   if(activeTurn){await call('turn/steer',{threadId:target.id,expectedTurnId:activeTurn,input});}
   else{const version=selectionVersion.current,revision=turnRevision.current;const params={threadId:target.id,input,model,effort,serviceTier:tier==='default'?null:tier,serviceTierForTurn:tier,clientUserMessageId:userId,collaborationMode:{mode:sendMode,settings:{model,reasoning_effort:effort,developer_instructions:null}}};const r=await call('turn/start',params);if(selectedRef.current?.id===target.id&&version===selectionVersion.current&&revision===turnRevision.current)setActiveTurn(r.turn?.status==='inProgress'?r.turn.id:null);}
   report(()=>loadThreadsRef.current());
  }catch(e){setError(e.message);setDraft(prev=>prev||draft);setAttachments(prev=>prev.length?prev:files);setItems(prev=>prev.filter(i=>!i.optimistic));}finally{setSending(false);}
 };
 const attachTransferred=(file,target=selectedRef.current?.id||'new',image=false)=>{
  const attachment=transferAttachment(file,image),append=previous=>previous.some(item=>item.transferId===file.id)?previous:[...previous,attachment];
  if(target===(selectedRef.current?.id||'new'))setAttachments(append);
  else{const saved=draftsRef.current.get(target)||{draft:'',attachments:[]};draftsRef.current.set(target,{...saved,attachments:append(saved.attachments)});}
 };
 const attachLocalFile=file=>{
  suspendPrediction();
  attachTransferred({...file,id:'local:'+file.path},selectedRef.current?.id||'new',/\.(png|jpe?g|webp|gif)$/i.test(file.name));
  setFilesOpen(false);
  requestAnimationFrame(()=>inputRef.current?.focus());
 };
 const onFiles=async files=>{
  const selectedFiles=[...files];if(!selectedFiles.length||attaching||sending)return;
  suspendPrediction();
  const target=selectedRef.current?.id||'new';setTransferOpen(true);setAttaching(true);
  try{const done=await transferRef.current.upload(selectedFiles,(file,source)=>attachTransferred(file,target,/^image\/(png|jpeg|webp|gif)$/.test(source.type)));if(done){setTransferOpen(false);inputRef.current?.focus();}}
  finally{setAttaching(false);}
 };
 const readFile=async(item,reference,preview=false)=>{
  const threadId=selectedRef.current.id,chunks=[];let offset=0,result;
  do{result=await call('attachment/read',{threadId,turnId:item.turnId,itemId:item.id,reference,offset});chunks.push(Uint8Array.from(atob(result.data),c=>c.charCodeAt(0)));if(result.nextOffset<=offset&&result.nextOffset<result.size)throw Error('文件内容已变化，请重新打开');offset=result.nextOffset;}while(offset<result.size);
  const blob=new Blob(chunks,{type:result.mime}),url=URL.createObjectURL(blob);
  if(preview)return {url,name:result.name,mime:result.mime,text:()=>blob.text()};
  const a=document.createElement('a');a.href=url;a.download=result.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
 };
 const readItem=async item=>{const r=await call('thread/items/read',{threadId:selectedRef.current.id,turnId:item.turnId,itemIds:[item.id]});const entry=r.data?.find(e=>e.item.id===item.id);if(!entry)throw Error('未找到这条历史内容');return {...entry.item,turnId:entry.turnId,outputDeferred:false};};
 const changeReviewer=async next=>{
  const threadId=selected?.id,version=selectionVersion.current;
  if(!threadId||changingReviewer||next===reviewer)return;
  setChangingReviewer(true);
  try{
   await call('thread/settings/update',{threadId,approvalsReviewer:next});
   if(version===selectionVersion.current)setReviewer(next);
  }catch(e){if(version===selectionVersion.current)setError('切换审批模式失败，'+e.message);}
  finally{setChangingReviewer(false);}
 };
 const respond=async params=>{
  const scope=approvalScope.current;
  const pending=approvalSubmissions.current;
  if(!onlineRef.current||approvalSyncError||pending.has(params.requestId))return;
  pending.add(params.requestId);
  const saveOutcome=state=>{
   if(approvalScope.current===scope&&pending.has(params.requestId))setApprovalOutcomes(prev=>({...prev,[params.requestId]:{state,threadId:params.threadId}}));
  };
  saveOutcome('submitting');
  try{
   const res=await call('respond',params);
   saveOutcome('accepted');
   if(approvalScope.current===scope)void reloadPending();
   return res;
  }catch(e){
   if(isApprovalUncertain(e))saveOutcome('uncertain');
   else if(approvalScope.current===scope){
    pending.delete(params.requestId);
    setApprovalOutcomes(prev=>{const next={...prev};delete next[params.requestId];return next;});
    if(e.code==='APPROVAL_SNAPSHOT_UNAVAILABLE'||e.code==='STALE_REQUEST')void reloadPending();
   }
   throw e;
  }
 };
 const canManageProjects=['project/create','project/delete','thread/metadata/update'].every(method=>boot?.methods?.includes(method));
 const selectProject=p=>{
  ++listVersion.current;
  setProject(p);
  if(!selectedRef.current)setCwd(projectPath(p)||boot?.defaults?.cwd||'');
 };
 const editMembership=()=>{
  setPopover(null);
  setProjectAction({type:'assign',thread:selected,project:threadProject(selected,projects,project)});
 };
 const saveProject=async params=>{
  if(projectAction.type==='assign'){
   const {thread}=await call('thread/metadata/update',params);
   updateMembership({threadId:thread.id,projectId:thread.projectId,projectDetached:thread.projectDetached});
   report(()=>loadThreadsRef.current());
  }else if(projectAction.type==='add'){
   const result=await call('project/create',params);
   selectProject(result.project);
   report(refreshProjects);
  }else{
   await call('project/delete',params);
   if(project?.id===params.projectId)selectProject(null);
   if(selectedRef.current?.projectId===params.projectId)updateMembership({threadId:selectedRef.current.id,projectId:null});
   report(refreshProjects);
  }
 };
 const canRegenerateTitle=boot?.titleStatus?.canRegenerate && boot.titleStatus.state==='ready' &&
  selected?.name && selected.name===selected.preview?.trim().replace(/\s+/g,' ').slice(0,60).trim();
 const regenerateTitle=async()=>{
  const threadId=selected.id;
  setPopover(null);
  const {title}=await call('regenerateTitle',{threadId});
  setSelected(prev=>prev?.id===threadId?{...prev,name:title}:prev);
  await loadThreadsRef.current();
 };
 const beginEdit=item=>report(async()=>{
  const threadId=selected.id,version=selectionVersion.current;
  const {data}=await call('thread/turns/list',{threadId,limit:1,itemsView:'notLoaded',sortDirection:'desc'});
  if(version!==selectionVersion.current)return;
  if(!data?.[0]||data[0].status==='inProgress')throw Error('请等当前任务完成后再编辑');
  if(data[0].id!==items.findLast(i=>i.turnId)?.turnId)throw Error('会话已更新，请刷新后确认最新内容');
  const original=item.content.find(p=>p.type==='text').text;
  if(item.content.some(p=>!['text','localImage','localAudio','mention','skill'].includes(p.type)))throw Error('该提问包含网页暂时无法重发的附件，请在桌面编辑');
  suspendPrediction();
  setEdit({threadId,item,original,version,expectedLatestTurnId:data[0].id});
 });
 const resendEdit=async text=>{
  const {threadId,item,original,expectedLatestTurnId,version}=edit;
  if(version!==selectionVersion.current||activeTurn)throw Error('会话已更新，请关闭编辑并刷新');
  const settings={model,effort,serviceTier:tier==='default'?null:tier,serviceTierForTurn:tier,
   collaborationMode:{mode,settings:{model,reasoning_effort:effort,developer_instructions:null}}};
  setSending(true);
  try{
   const result=await call('editMessage',{threadId,turnId:item.turnId,itemId:item.id,original,text,settings,userConfirmed:true,expectedLatestTurnId});
   if(version!==selectionVersion.current)return;
   setEdit(null);++selectionVersion.current;autoScroll.current=true;setItems([]);setHistoryCursor(null);setSeen(null);
   setActiveTurn(result.turn?.status==='inProgress'?result.turn.id:null);
   await Promise.all([reloadHistory(threadId),reloadActiveTurn(threadId),loadThreadsRef.current()]).catch(e=>setError(e.message));
  }catch(e){
   if(version===selectionVersion.current)report(()=>Promise.all([reloadHistory(threadId),reloadActiveTurn(threadId)]));
   throw e;
  }finally{setSending(false);}
 };
 const changeTitle=async()=>{const name=prompt('聊天名称',titleOf(selected));if(name?.trim()){await call('thread/name/set',{threadId:selected.id,name:name.trim()});setSelected(prev=>({...prev,name:name.trim()}));await loadThreadsRef.current();}setPopover(null);};
 const toggleArchive=async()=>{await call(archived?'thread/unarchive':'thread/archive',{threadId:selected.id});newChat();await loadThreadsRef.current();};
 const fork=async(clear=false)=>{const result=await call('thread/fork',{threadId:selected.id});await loadThreadsRef.current();await selectThread(result.thread,clear===true);setPopover(null);};
 const togglePin=id=>setPinned(prev=>{const next=prev.includes(id)?prev.filter(x=>x!==id):[...prev,id];localStorage.setItem('forge-web-pinned',JSON.stringify(next));return next;});
 const sources=useMemo(()=>searchResults(items.filter(x=>x.type==='webSearch').flatMap(x=>x.results||[])),[items]);
 const openThread=id=>report(async()=>{const result=await call('thread/read',{threadId:id,includeTurns:false});await selectThread(result.thread);});
 const composeReply=text=>{suspendPrediction();setDraft(previous=>previous?previous+'\n'+text:text);inputRef.current?.focus();};
 const showAgentRoom=()=>{suspendPrediction();setSidePanel(null);setPopover(null);setAgentRoomOpen(true);};
 const runCommand=async(id,value)=>{
  const threadId=selected?.id;
  const show=result=>setCommandResult({...result,threadId});
  const clear=()=>setDraft(prev=>prev===draft?'':prev);
  suspendPrediction();setPopover(null);setError('');
  if(['new','chat','project','fork','review','compact'].includes(id)&&attachments.length){
   setError('请先发送或移除输入框中的附件');return;
  }
  switch(id){
   case 'plan':
    setMode((value||mode!=='plan')?'plan':'default');
    if(value)return send({message:value,sendMode:'plan'});
    return clear();
   case 'goal':return send({message:value,sendMode:'default',goal:true});
   case 'model':case 'persistent':
    chooseModel(value.model);
    if(id==='persistent'){setMode('default');setEffort('persistent');}
    return clear();
   case 'reasoning':setEffort(value.id);return clear();
   case 'skill':
    setAttachments(prev=>prev.some(a=>a.input.path===value.path)?prev:[...prev,{name:'$'+value.name,input:{type:'skill',name:value.name,path:value.path}}]);
    return clear();
   case 'init':return setDraft('请检查当前项目。如果根目录已有 AGENTS.md，请保留原文件并告知我。否则请根据项目的实际结构、构建、测试和编码约定创建 AGENTS.md。');
   case 'new':newChat(true);setCwd(cwd);return;
   case 'project':case 'chat':{
    const next=value?.project||null;
    newChat(true);selectProject(next);setCwd(projectPath(next)||boot?.defaults?.cwd||'');return;
   }
  }
  setSending(true);
  try{
   if(id==='fork')return await fork(true);
   if(id==='review'){
    const target=await ensureThread();
    const revision=turnRevision.current;
    const result=await call('review/start',{threadId:target.id,target:value.instructions?{type:'custom',instructions:value.instructions}:{type:'uncommittedChanges'}});
    if(selectedRef.current?.id===target.id&&revision===turnRevision.current&&result.turn?.status==='inProgress')setActiveTurn(result.turn.id);
    report(()=>loadThreadsRef.current());
   }else if(id==='compact'){
    await call('thread/compact/start',{threadId});
    show({title:'压缩上下文',lines:['已请求客户端压缩当前聊天']});
   }else show(await commandInfo(id,{call,threadId,model:modelLabel(model,models)+' · '+(effortLabels[effort]||effort),usage,methods:boot.methods}));
   clear();
  }catch(e){setError(e.message);}finally{setSending(false);}
 };
 const slash=useSlashMenu({draft,setDraft,methods:boot?.methods,threadId:selected?.id,cwd,models,efforts,mode,active:!!activeTurn,projects,call,run:runCommand,
  online:connection.online,composing,inputRef,busy:sending||attaching||loading,setError,info:commandResult?.threadId===selected?.id?commandResult:null,setInfo:setCommandResult,effortLabels});
 const submit=()=>{if(!sending&&!attaching&&!loading&&!slash.submit())void send();};
 const lockPage=()=>{setProjectAction(null);suspendPrediction();saveDraft();sessionStorage.setItem('forge-web-locked','1');setLocking(true);setLockError('');setFilesOpen(false);setLocked(true);setAuth(false);setPluginsOpen(false);setAgentRoomOpen(false);setScreenshotOpen(false);setTransferOpen(false);setSettings(false);setPopover(null);setLoginNotice('');clientRef.current?.close();};
 const lockButton=<button className="lock-button" aria-label="锁定网页" title="锁定网页" onClick={lockPage}><Icon name="lock" size={18}/></button>;
 const screenshotButton=<button className="screenshot-button" title="获取截屏" aria-label="获取截屏" disabled={screenshotBusy} onClick={()=>{suspendPrediction();setScreenshotOpen(true);void screenshotRef.current?.capture();}}><Icon name="camera" size={20}/></button>;
 const transferButton=<button className="transfer-button" title="传输文件" aria-label="传输文件" onClick={()=>setTransferOpen(true)}><Icon name="transfer" size={20}/></button>;
 const themeToggle=<button className="theme-toggle" aria-label={theme==='dark'?'切换到白天模式':'切换到黑夜模式'} title={theme==='dark'?'白天模式':'黑夜模式'} onClick={()=>setTheme(theme==='dark'?'light':'dark')}><Icon name={theme==='dark'?'sun':'moon'} size={19}/></button>;
 const relevantApprovals=approvals.filter(r=>pendingThread(r)===selected?.id);
 const approvalDisabled=!connection.online||!!approvalSyncError||['degraded','unavailable'].includes(boot?.approvalStatus?.state);
 if(auth===null&&!locked)return <div className="loading-screen">正在连接…</div>;
 if(!auth||locked)return <Login notice={loginNotice} locked={locked} locking={locking} lockError={lockError} onLogin={()=>{sessionStorage.removeItem('forge-web-locked');setLocked(false);setLockError('');setLoginNotice('');setAuth(true);}}/>;
 return <div className={'app '+(sidebar&&!agentRoomOpen?'sidebar-open':'sidebar-closed')+(sidePanel?' right-open':'')+(agentRoomOpen?' agent-room-open':'')}>
  <nav className="rail" aria-label="主导航">
   <button className={agentRoomOpen?'':'rail-home'} aria-label="主页" onClick={()=>{setAgentRoomOpen(false);newChat();}}><Icon name="home" size={22}/></button>
   <button aria-label="搜索聊天" onClick={()=>{setAgentRoomOpen(false);setSidebar(true);requestAnimationFrame(()=>document.querySelector('#search')?.focus());}}><Icon name="search" size={21}/></button>
   <button aria-label="归档聊天" className={archived&&!agentRoomOpen?'active':''} onClick={()=>{if(!agentRoomOpen)setArchived(value=>!value);else setArchived(true);setAgentRoomOpen(false);setSidebar(true);}}><Icon name="archive" size={21}/></button>
   <button aria-label="多智能体聊天室" title="多智能体聊天室" className={agentRoomOpen?'active':''} aria-current={agentRoomOpen?'page':undefined} onClick={showAgentRoom}><Icon name="chat" size={21}/></button>
   <div className="rail-bottom">{lockButton}{screenshotButton}{transferButton}{themeToggle}<button aria-label="设置" onClick={()=>setSettings(true)}><Icon name="settings" size={22}/></button></div>
  </nav>
  {sidebar&&!agentRoomOpen&&<><aside className="sidebar"><div className="brand-row"><button className="brand" onClick={newChat}>Codex <Icon name="down" size={14}/></button><button aria-label="收起侧栏" onClick={()=>setSidebar(false)}><Icon name="sidebar"/></button></div><button className="new-chat" onClick={newChat}><Icon name="new"/>新聊天 <kbd>Ctrl N</kbd></button><div className="search-box"><Icon name="search" size={16}/><input id="search" placeholder="搜索聊天" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button aria-label="清除搜索" onClick={()=>setQuery('')}><Icon name="close" size={14}/></button>}</div><div className="sidebar-scroll">
   <ProjectList projects={projects} project={project} onSelect={selectProject} onOpen={setProjectAction} ready={!!boot} canManage={canManageProjects} Icon={Icon}/>
   <div className="section-label">{archived?'已归档':project?'项目聊天':'最近'}<button title={archived?'返回最近聊天':'查看归档'} aria-label={archived?'返回最近聊天':'查看归档'} onClick={()=>setArchived(v=>!v)}><Icon name={archived?'back':'archive'} size={14}/></button></div>
   <button className="agent-room-mobile-entry" onClick={showAgentRoom}><Icon name="chat" size={18}/>多智能体聊天室</button>
   {mainThreads(threads).sort((a,b)=>Number(pinned.includes(b.id))-Number(pinned.includes(a.id))).map(thread=><button key={thread.id} className={'thread-row '+(selected?.id===thread.id?'selected':'')} onClick={()=>report(()=>selectThread(thread))} title={titleOf(thread)}><span className="thread-label"><span>{pinned.includes(thread.id)&&<span className="pin">◇ </span>}{titleOf(thread)}</span></span>{thread.readState?.firstUnread&&<span className="thread-unread" aria-label="未读" title="未读"/>}{thread.status?.type==='active'&&<span className="running-dot" aria-label="正在运行"/>}{approvals.some(r=>pendingThread(r)===thread.id)&&<span className="attention-dot"/>}</button>)}{!mainThreads(threads).length&&boot&&<p className="empty-project">{query?'没有找到匹配的聊天':'这里还没有聊天'}</p>}{listCursor&&<button className="load-more" onClick={()=>report(()=>loadThreads(true,listCursor))}>加载更多聊天</button>}</div><div className="sidebar-footer"><span className={'connection-dot '+(connection.online?'online':'')}/><span>{connection.online?'本机已连接':connection.connected?'等待本机 Codex':'正在重新连接…'}</span><button aria-label="刷新列表" onClick={()=>report(initialize)}><Icon name="refresh" size={15}/></button><div className="mobile-tools">{lockButton}{screenshotButton}{transferButton}{themeToggle}<button aria-label="设置" onClick={()=>setSettings(true)}><Icon name="settings" size={20}/></button></div></div></aside><div className="sidebar-backdrop" onClick={()=>setSidebar(false)}/></>}
  {agentRoomOpen?<AgentRoomView key={pluginEpoch} call={call} subscribe={subscribePlugins} capability={boot?.webPlugins} online={connection.online} theme={theme} onClose={()=>setAgentRoomOpen(false)} tools={<>{themeToggle}{lockButton}</>}/>:<main className="main"><header className="chat-header"><div className="chat-title">{!sidebar&&<button aria-label="打开侧栏" onClick={()=>setSidebar(true)}><Icon name="sidebar"/></button>}<span>{selected?titleOf(selected):''}</span>{selected&&<small>{shortPath(selected.cwd)}</small>}</div><div className="header-actions"><button aria-label="本机文件" title="本机文件" onClick={()=>setFilesOpen(true)}><Icon name="folder"/></button><button aria-label="查看子代理" title="子代理" onClick={()=>setSidePanel(sidePanel==='agents'?null:'agents')}><Icon name="agents"/></button><button className="plugins-nav-button" aria-label="打开插件" title="Forge 插件" onClick={()=>setPluginsOpen(true)}><Icon name="plugins"/></button>{selected&&<button className="header-project" title={canManageProjects?'管理聊天项目 · '+selected.cwd:selected.cwd} onClick={canManageProjects?editMembership:undefined}><Icon name="folder" size={15}/>{shortPath(selected.cwd)}</button>}{selected&&<div data-popover className="menu-anchor"><button aria-label="聊天菜单" onClick={()=>setPopover(popover==='thread'?null:'thread')}><Icon name="more"/></button>{popover==='thread'&&<div className="popover thread-menu">
   {canManageProjects&&<button onClick={editMembership}>管理聊天项目</button>}
   <button onClick={()=>report(changeTitle)}>重命名</button>{canRegenerateTitle&&<button onClick={()=>report(regenerateTitle)}>重新生成标题</button>}<button onClick={()=>togglePin(selected.id)}>{pinned.includes(selected.id)?'取消置顶':'置顶此聊天'}</button><button onClick={()=>report(fork)}>从此聊天分支</button>
   <CopyButton key={selected.id} text={'codex://threads/'+encodeURIComponent(selected.id)} label="复制会话深度链接" className="thread-copy" failureLabel="复制失败，请重试"/>
   <button onClick={()=>report(toggleArchive)}>{archived?'恢复聊天':'归档聊天'}</button>
  </div>}</div>}</div></header>
   {!connection.online&&<div className="offline-banner"><span className="connection-dot"/> {connection.connected?'请保持本机 Codex Forge 运行，并启用“网页聊天”插件。':'正在重新连接网页服务…'}</div>}
   {connection.online&&<ApprovalAvailability bootstrap={boot} syncError={approvalSyncError}/>}
   {agentInfo(selected)?.parentId&&<div className="chat-parent-link">子代理 · <button onClick={()=>openThread(agentInfo(selected).parentId)}>↑ 返回主会话</button>{agentInfo(selected).role&&<span>{agentInfo(selected).role}</span>}</div>}
   {edit&&selected?.id===edit.threadId&&edit.version===selectionVersion.current&&<EditMessage edit={edit} blocked={!!activeTurn||!connection.online} onClose={()=>setEdit(null)} onSend={resendEdit}/>}
   <div className="conversation-frame">
   {selected&&<MessageRail key={selected.id} items={presented} scrollRef={scrollRef} autoScroll={autoScroll} more={historyCursor?()=>{autoScroll.current=false;report(()=>reloadHistory(selected.id,true,historyCursor));}:null}/>}
   <div className="conversation" ref={scrollRef} onScroll={e=>{const el=e.currentTarget;autoScroll.current=el.scrollHeight-el.scrollTop-el.clientHeight<120;}}>
    {!selected?<div className="welcome"><div className="codex-logo">›_</div><h1>我们要构建什么？</h1></div>:<div className="transcript">{historyCursor&&<button className="load-history" onClick={()=>{autoScroll.current=false;report(()=>reloadHistory(selected.id,true,historyCursor));}}>加载更早的消息</button>}{loading&&<div className="history-loading">正在读取聊天…</div>}<Transcript key={selected.id} items={presented.filter(item=>item.type!=='turnDiff'||!items.some(other=>other.type==='fileChange'&&other.turnId===item.turnId))} activeTurn={activeTurn} onEdit={boot?.editMessage&&connection.online&&!agentInfo(selected)&&!activeTurn&&!sending&&!loading?beginEdit:null} onRead={readItem} onFile={readFile} onOpenThread={openThread} onCompose={composeReply} sources={sources} models={models} threads={threads} threadId={selected.id}/>
    {relevantApprovals.map(r=><Approval key={r.id} request={r} onRespond={respond} disabled={approvalDisabled} outcome={r.outcome||approvalOutcomes[r.id]}/>)}
    <div ref={endRef}/></div>}
   </div>
   </div>
   <div className="composer-area">{error&&<div className="error-banner" role="alert"><span>{error}</span><button aria-label="关闭错误" onClick={()=>setError('')}><Icon name="close" size={15}/></button></div>}<div className="composer-wrap"><div className="environment-row"><span><Icon name="computer" size={16}/>此计算机</span><button title={cwd} onClick={()=>setPopover(popover==='cwd'?null:'cwd')} data-popover><Icon name="folder" size={15}/><span>{shortPath(cwd)}</span></button>{popover==='cwd'&&<div className="popover cwd-popover" data-popover><label>本机工作目录<input value={cwd} disabled={!!selected} placeholder="D:\Code" onChange={e=>setCwd(e.target.value)}/></label><small>{selected?'当前聊天的工作目录':'新聊天将在这个目录中工作'}</small></div>}</div><div className="composer" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const files=[...e.dataTransfer.files];report(()=>onFiles(files));}}>{attachments.length>0&&<div className="attachments">{attachments.map((f,i)=><span key={i} title={f.transferId?.startsWith('local:')?f.transferId.slice(6):f.name}><Icon name="paperclip" size={14}/>{f.name}<button aria-label={'移除 '+f.name} onClick={()=>setAttachments(prev=>prev.filter((_,j)=>j!==i))}><Icon name="close" size={12}/></button></span>)}</div>}
    {slash.panel}<div className="composer-input"><textarea {...slash.props} ref={inputRef} aria-label="消息" aria-describedby={prediction?.text?'prediction-suggestion':undefined} placeholder={prediction?.text?'':activeTurn?'追加指令…':'随心输入，键入 / 查看命令'} value={draft} rows={2} onChange={e=>{suspendPrediction();setCommandResult(null);setDraft(e.target.value);}} onCompositionStart={()=>{suspendPrediction();setComposing(true);}} onCompositionEnd={()=>setComposing(false)} onKeyDown={e=>{
     if(e.nativeEvent.isComposing||composing||e.keyCode===229)return;
     if(slash.onKeyDown(e))return;
     if(e.key==='Tab'&&!e.shiftKey&&prediction?.phase==='suggestion'){e.preventDefault();void acceptPrediction();return;}
     if(e.key==='Escape'&&prediction){e.preventDefault();predictionRef.current.dismiss();return;}
     if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();submit();}
    }} onPaste={e=>{const files=[...e.clipboardData.files];if(files.length){e.preventDefault();report(()=>onFiles(files));}}}/>{!draft&&prediction?.phase==='suggestion'&&<div id="prediction-suggestion" className="prediction-ghost">{prediction.text}</div>}</div>
    {!draft&&prediction&&['pending','suggestion','error'].includes(prediction.phase)&&<div className="prediction-actions" aria-live="polite">{prediction.phase==='suggestion'?<><span>下一条提示词</span><button className="prediction-accept" disabled={prediction.accepting} onClick={()=>void acceptPrediction()}>采用 <kbd>Tab</kbd></button><button aria-label="关闭提示词建议" title="Esc 关闭" onClick={()=>predictionRef.current.dismiss()}><Icon name="close" size={14}/></button></>:prediction.phase==='pending'?<><span>正在预测下一条提示词…</span><button aria-label="取消提示词预测" onClick={()=>predictionRef.current.dismiss()}><Icon name="close" size={14}/></button></>:<><span>{prediction.error?.message}</span><button aria-label="关闭预测提示" onClick={()=>predictionRef.current.dismiss()}><Icon name="close" size={14}/></button></>}</div>}
    <div className="composer-toolbar"><div className="composer-left"><input ref={uploadRef} type="file" multiple hidden onChange={e=>{const files=[...e.target.files];report(()=>onFiles(files));e.target.value='';}}/><button title="上传文件并加入聊天（最大 64 MB）" aria-label="添加附件" disabled={attaching||sending||!connection.online} onClick={()=>uploadRef.current.click()}><Icon name="plus" size={21}/></button><div className="menu-anchor" data-popover><button className="mode-button" aria-label={mode==='plan'?'计划模式':'Codex 模式'} onClick={()=>setPopover(popover==='mode'?null:'mode')}><Icon name={mode==='plan'?'new':'shield'} size={17}/><span>{mode==='plan'?'计划':'Codex'}</span><Icon name="down" size={12}/></button>{popover==='mode'&&<div className="popover mode-menu">{[['default','Codex','执行任务并完成修改'],['plan','计划','先讨论并制定计划']].map(([id,name,desc])=><button className={mode===id?'chosen':''} key={id} onClick={()=>{setMode(id);setPopover(null);}}><span><strong>{name}</strong><small>{desc}</small></span>{mode===id&&<Icon name="check" size={16}/>}</button>)}</div>}</div></div><div className="composer-right"><div className="menu-anchor" data-popover><button className="model-button" title={modelLabel(model,models)} onClick={()=>setPopover(popover==='model'?null:'model')}><span>{modelLabel(model,models)}</span><span className="effort-label">{effortLabels[effort]||effort}</span>{tier!=='default'&&<Icon name="bolt" size={14}/>}<Icon name="down" size={12}/></button>{popover==='model'&&<div className="popover model-menu"><ModelOptions models={models} model={model} onChoose={chooseModel}/><div className="menu-divider"/><div className="menu-label">思考强度</div><div className="segmented">{efforts.map(e=><button key={e.reasoningEffort} className={effort===e.reasoningEffort?'chosen':''} onClick={()=>setEffort(e.reasoningEffort)} title={e.description}>{effortLabels[e.reasoningEffort]||e.reasoningEffort}</button>)}</div><div className="menu-label">速度</div><div className="speed-options">{tiers.map(t=><button key={t.id} className={tier===t.id?'chosen':''} onClick={()=>setTier(t.id)}><Icon name={t.id==='default'?'chat':'bolt'} size={15}/>{tierLabels[t.id]||t.name}{tier===t.id&&<Icon name="check" size={14}/>}</button>)}</div></div>}</div>{activeTurn&&!draft.trim()&&!attachments.length?<button className="send-button stop-button" title="停止" aria-label="停止" onClick={()=>report(()=>call('turn/interrupt',{threadId:selected.id,turnId:activeTurn}))}><Icon name="stop" size={17}/></button>:<button className="send-button" title={activeTurn?'追加指令':'发送'} aria-label={activeTurn?'追加指令':'发送'} disabled={sending||attaching||!connection.online||(!draft.trim()&&!attachments.length)} onMouseDown={e=>e.preventDefault()} onClick={submit}><Icon name="arrow" size={20}/></button>}</div></div></div></div><div className="composer-footer"><label className="review-mode" title="仅变更当前会话后续轮次的审批人，保留工作区权限和已有待审批请求">
     <Icon name="shield" size={13}/>
     {selected&&reviewer&&reviewer!=='never'&&!agentInfo(selected)&&boot?.methods?.includes('thread/settings/update')
      ?<select aria-label="会话审批模式" value={reviewer} onChange={e=>changeReviewer(e.target.value)}
        disabled={changingReviewer||loading||sending||!connection.online}>
        <option value="auto_review">自动审批</option>
        <option value="user">人工审批</option>
       </select>
      :!selected?'跟随桌面权限':reviewer==='never'?'不请求审批':reviewer==='user'?'人工审批':reviewer==='auto_review'?'自动审批':'本机权限'}
     {changingReviewer?'保存中…':activeTurn&&selected&&reviewer&&reviewer!=='never'?'下轮生效':''}
    </label>{usage&&<span title={JSON.stringify(usage)}>上下文 {Math.round((usage.last?.totalTokens||usage.total?.totalTokens||0)/1000)}k{usage.modelContextWindow?' / '+Math.round(usage.modelContextWindow/1000)+'k':''}</span>}<span>Enter 发送 · Shift Enter 换行</span></div></div>
  </main>}
  {projectAction&&<ProjectDialog action={projectAction} projects={projects} online={connection.online} onSave={saveProject} onClose={()=>setProjectAction(null)}/>}
  <DesktopScreenshot ref={screenshotRef} open={screenshotOpen} onClose={()=>setScreenshotOpen(false)} onBusy={setScreenshotBusy} call={call} capability={boot?.desktopScreenshot} online={connection.online}/>
  {filesOpen&&<LocalFiles prepareUpload={prepareUpload} onAttach={attachLocalFile} call={call} Icon={Icon} online={connection.online} capability={boot?.localFiles} onClose={()=>setFilesOpen(false)}/>}
  <FileTransfer prepareUpload={prepareUpload} ref={transferRef} open={transferOpen} onClose={()=>setTransferOpen(false)} call={call} capability={boot?.fileTransfer} online={connection.online} items={items} threadId={selected?.id} onAttach={file=>attachTransferred(file)}/>
  {sidePanel&&!agentRoomOpen&&<RightSidebar key={pluginEpoch} tab={sidePanel} onTab={setSidePanel} onClose={()=>setSidePanel(null)} call={call} subscribePlugins={subscribePlugins} subscribeThreads={subscribeThreads} capability={boot?.webPlugins} online={connection.online} selected={selected} theme={theme} pluginEpoch={pluginEpoch} apiVersion={boot?.apiVersion||0} activity={threadActivity.current} onOpenThread={openThread} onOpenAgentRoom={showAgentRoom}/>}
  {settings&&<div className="modal-backdrop" onClick={()=>setSettings(false)}><section className="settings-modal" role="dialog" aria-modal="true" aria-label="设置" onClick={e=>e.stopPropagation()}><header><h2>设置</h2><button aria-label="关闭设置" onClick={()=>setSettings(false)}><Icon name="close"/></button></header><label>外观<select value={theme} onChange={e=>setTheme(e.target.value)}><option value="dark">黑夜</option><option value="light">白天</option></select></label><div className="settings-row">连接状态<strong>{connection.online?'本机在线':'本机离线'}</strong></div><div className="settings-row">客户端接口<strong>Forge API {boot?.apiVersion||6}</strong></div><p>模型、工具和会话由你的本机 Codex 客户端运行。</p><PasswordSettings onSaved={()=>{setLoginNotice("访问口令已修改，请使用新口令登录。");clientRef.current?.close();setSettings(false);setAuth(false);}}/><button className="logout" onClick={async()=>{await fetch('/api/logout',{method:'POST'});setAuth(false);setSettings(false);}}><Icon name="logout"/>退出网页登录</button></section></div>}
 </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
