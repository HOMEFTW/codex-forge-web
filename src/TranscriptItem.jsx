import {modelLabel} from './models.js';
import React,{useEffect,useMemo,useState} from 'react';
import RichText,{UserText,CodeBlock,CopyButton,Diff,Media} from './RichText.jsx';
import {diffLines,formatDuration,imageUrl,localReference,safeUrl,searchResults,statusText} from './render-data.js';
import {messageText} from './history.js';
import {delegation,sentThreadMessage,receivedToolMessage} from './thread-message.js';
import {desktopPrompt} from '../shared/file-references.cjs';
import {assistantText} from './assistant-text.js';
import {agentEntries,threadTitle} from './subagents.js';

function Status({item}) {
 const status=item.status||(item.success===false?'failed':''),duration=item.durationMs??(item.completedAtMs&&item.startedAtMs?item.completedAtMs-item.startedAtMs:null);
 return <span className={'module-status status-'+status}>{status==='inProgress'&&<span className="running-dot"/>}{statusText(status)}{duration!=null&&<span>{formatDuration(duration)}</span>}</span>;
}
export function DataView({value,depth=0}) {
 if(value===null||value===undefined)return <span className="module-muted">无</span>;
 if(typeof value!=='object')return <span className="data-value">{String(value)}</span>;
 if(depth>5)return <CodeBlock language="json" text={JSON.stringify(value,null,2)}/>;
 if(Array.isArray(value)){
  if(!value.length)return <span className="module-muted">无记录</span>;
  const keys=[...new Set(value.flatMap(v=>v&&typeof v==='object'&&!Array.isArray(v)?Object.keys(v):[]))];
  if(keys.length>0&&keys.length<=8&&value.every(v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.values(v).every(x=>x===null||typeof x!=='object')))return <div className="data-table-scroll" tabIndex={0}><table className="data-table"><thead><tr>{keys.map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{value.map((v,i)=><tr key={i}>{keys.map(k=><td key={k}>{String(v[k]??'')}</td>)}</tr>)}</tbody></table></div>;
  return <ol className="data-list">{value.map((v,i)=><li key={i}><DataView value={v} depth={depth+1}/></li>)}</ol>;
 }
 return <dl className="data-object">{Object.entries(value).map(([key,v])=><div key={key}><dt>{key}</dt><dd>{v&&typeof v==='object'?<details><summary>{Array.isArray(v)?`${v.length} 项`:'展开'}</summary><DataView value={v} depth={depth+1}/></details>:<DataView value={v} depth={depth+1}/>}</dd></div>)}</dl>;
}

export function FileChanges({changes=[]}) {
 return <div className="file-changes">{changes.map((change,i)=>{
  const kind=typeof change.kind==='object'?change.kind?.type:change.kind,rows=diffLines(change.diff||'',kind),added=rows.filter(x=>x.kind==='add').length,removed=rows.filter(x=>x.kind==='remove').length;
  return <details className="file-diff" key={change.path||i}><summary><span className={'file-kind kind-'+kind}>{{add:'A',delete:'D',update:'M'}[kind]||'M'}</span><span className="file-path" title={change.path}>{change.path||'文件差异'}</span><span className="diff-stat"><span>+{added}</span><span>−{removed}</span></span></summary>{change.kind?.move_path&&<div className="module-muted">重命名为 {change.kind.move_path}</div>}<Diff text={change.diff||''} kind={kind}/></details>;
 })}</div>;
}

export function SearchResults({results}) {
 const rows=useMemo(()=>searchResults(results),[results]);
 return rows.length?<div className="search-results">{rows.map(row=><a className="search-result" href={row.url} key={row.url} target="_blank" rel="noopener noreferrer"><small>{new URL(row.url).hostname}</small><strong>{row.title}</strong>{row.snippet&&<p>{row.snippet}</p>}<span aria-hidden="true">↗</span></a>)}</div>:null;
}

export function commandSummary(item){
 const action=item.commandActions?.find(x=>x.type!=='unknown');
 const label=({read:'读取文件',listFiles:'浏览目录',search:'搜索文件'})[action?.type]||'执行命令';
 const command=(item.command||'').replace(/^(?:"[^"]*\\(?:pwsh|powershell)\.exe"|(?:pwsh|powershell)(?:\.exe)?)\s+-Command\s+/i,'').replace(/\s+/g,' ').trim();
 return {label,detail:action?.name||action?.query||command};
}

const isImageBlock=part=>['image','inputImage','input_image','localImage'].includes(part?.type);
const imageSource=part=>part.path||part.imageUrl||part.image_url?.url||part.image_url||part.url||(part.data?`data:${part.mimeType||'image/png'};base64,${part.data}`:'');
const toolContent=item=>item.result?.content||item.contentItems||(Array.isArray(item.output)?item.output:null);
function imageBlocks(content){
 const images=[];
 for(const part of content||[]){
  if(isImageBlock(part))images.push(part);
  else if(typeof part?.text==='string'&&part.text.includes('"content"')&&/image/i.test(part.text)){
   let data;try{data=JSON.parse(part.text);}catch{continue;}
   if(Array.isArray(data?.content))images.push(...imageBlocks(data.content));
  }
 }
 return images;
}
export function ToolImages({item,onFile}){
 const images=useMemo(()=>imageBlocks(toolContent(item)),[item]);
 if(item.originalImageCount>0)return Array.from({length:item.originalImageCount},(_,i)=><Media key={'original-'+i} source={'forge-tool-image:'+i} label="工具返回图片" onFile={(ref,preview)=>onFile(item,ref,preview)}/>);
 if(item.originalImageCount===0||images.some(image=>image.data?.includes('chars truncated')))return <small className="error-text">图片记录已截断，未找到完整输出。</small>;
 return images.map((image,i)=><Media key={i} source={imageSource(image)} label="工具返回图片" onFile={(ref,preview)=>onFile(item,ref,preview)}/>);
}
function ContentBlocks({content,onFile,onOpenThread,separateImages=false}) {
 return <div className="tool-content">{(content||[]).map((part,i)=>{
  if(typeof part==='string')return <RichText key={i} text={part} onFile={onFile} onOpenThread={onOpenThread}/>;
  if(['text','inputText','input_text','output_text'].includes(part.type)){
   let data;try{data=JSON.parse(part.text);}catch{}
   if(!data&&separateImages&&part.text?.includes('chars truncated')&&/image/i.test(part.text))return null;
   if(data&&typeof data==='object')return data.content?<ContentBlocks key={i} content={data.content} onFile={onFile} onOpenThread={onOpenThread} separateImages={separateImages}/>:<DataView key={i} value={data}/>;
   return <RichText key={i} text={part.text||''} onFile={onFile} onOpenThread={onOpenThread}/>;
  }
  if(isImageBlock(part))return separateImages?null:<Media key={i} source={imageSource(part)} label="工具返回图片" onFile={onFile}/>;
  if(['audio','inputAudio'].includes(part.type))return <Media key={i} kind="audio" source={part.audioUrl||part.url||(part.data?`data:${part.mimeType||'audio/wav'};base64,${part.data}`:'')} label="音频" onFile={onFile}/>;
  if(part.type==='resource_link')return <div key={i} className="module-card resource-link"><strong>{part.title||part.name||'资源'}</strong>{part.description&&<p>{part.description}</p>}{safeUrl(part.uri)?<a href={part.uri} target="_blank" rel="noopener noreferrer">打开资源 ↗</a>:<small>此资源可在本机 Codex 中打开。</small>}</div>;
  if(part.type==='resource')return part.resource?.text?<RichText key={i} text={part.resource.text} onFile={onFile}/>:<DataView key={i} value={{uri:part.resource?.uri,mimeType:part.resource?.mimeType}}/>;
  return <DataView key={i} value={part}/>;
 })}</div>;
}

function ToolResult({item,onFile,onOpenThread,separateImages}) {
 if(item.echo)return <pre className="echo-output">{item.output}</pre>;
 const content=toolContent(item);
 const appUri=item.mcpAppUi?.resourceUri||item.mcpAppResourceUri;
 return <>
  {item.progressMessage&&<div className="tool-progress" role="status">{item.progressMessage}</div>}
  {item.error&&<p className="error-text" role="alert">{item.error.message||String(item.error)}</p>}
  {content?<ContentBlocks content={content} onFile={onFile} onOpenThread={onOpenThread} separateImages={separateImages}/>:typeof item.output==='string'?<RichText text={item.output} onFile={onFile}/>:item.result&&<DataView value={item.result}/>}
  {item.result?.structuredContent!=null&&<details className="structured-result" open={!content?.length}><summary>结构化结果</summary><DataView value={item.result.structuredContent}/></details>}
  {appUri&&<div className="desktop-module"><strong>{item.appContext?.appName||'应用交互卡片'}</strong><span>此应用需要桌面连接，请在本机 Codex 中打开。返回内容已显示在上方。</span></div>}
  {item.arguments!=null&&<details className="tool-arguments"><summary>调用参数</summary><DataView value={item.arguments}/></details>}
 </>;
}

function QuestionCards({questions,onCompose}) {
 return <div className="question-cards">{questions.map((q,i)=><section key={i} className="module-card"><strong>{q.title||q.question}</strong><div className="question-options">{q.options?.map((option,j)=>{const text=typeof option==='string'?option:option.label;return <button key={j} title="填入回复，确认后发送" onClick={()=>onCompose?.(`${q.title||q.question}\n${text}`)}>{text}</button>;})}</div><small className="module-muted">选择会填入输入框，确认后发送。</small></section>)}</div>;
}

export default function TranscriptItem({item:source,onRead,onFile,onOpenThread,onCompose,onEdit,sources,models=[],threads=[],threadId,streaming=false,separateImages=false}) {
 const [detail,setDetail]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{setDetail(null);setError('');},[source]);
 const item=detail?{...source,...detail}:source,text=item.type==='agentMessage'?assistantText(messageText(item),{streaming}):messageText(item);
 const prompt=item.type==='userMessage'?desktopPrompt(text):null;
 const file=(ref,preview)=>onFile(item,ref,preview);
 const read=async()=>{setBusy(true);setError('');try{setDetail(await onRead(item));}catch(e){setError(e.message+'；可在本机 Codex 查看完整内容。');}finally{setBusy(false);}};
 const expand=event=>{if(event.currentTarget===event.target&&event.currentTarget.open&&item.outputDeferred&&!busy&&!detail)void read();};
 const received=item.type==='userMessage'?delegation(text):receivedToolMessage(item),sent=sentThreadMessage(item),communication=received||sent;
 if(communication){
  const incoming=!!received||sent?.threadId===threadId,peerId=received?.threadId||(!incoming?sent?.threadId:null),peer=threads.find(thread=>thread.id===peerId),peerName=peer?threadTitle(peer):peerId||'来源会话';
  return <section className="module-card thread-message-card"><header className="module-toolbar"><strong>{incoming?'收到其他会话的消息':'发往其他会话的消息'}</strong>{sent&&!incoming&&<Status item={item}/>}</header><div className="thread-message-source"><span title={peerId||undefined}>{incoming?peerName:'本会话'}</span><span aria-hidden="true">→</span><span title={!incoming?peerId:undefined}>{incoming?'本会话':peerName}</span>{onOpenThread&&peerId&&<button onClick={()=>onOpenThread(peerId)}>{incoming?'打开来源会话':'打开目标会话'} ↗</button>}</div><RichText text={communication.text} onFile={file} onOpenThread={onOpenThread}/><CopyButton text={communication.text} label="复制会话消息"/>{sent&&item.error&&<p className="error-text" role="alert">{item.error.message||String(item.error)}</p>}</section>;
 }
 if(item.type==='agentMessage'&&!text.trim()&&!item.questions?.length&&!item.memoryCitation)return null;
 if(item.type==='userMessage')return <article data-message-id={item.id} className={'message user '+(item.optimistic?'pending':'')}><div className="user-bubble">{prompt&&<div className="native-attachments">{prompt.files.map(({label,reference},i)=><button className="chat-file" key={i} title={decodeURIComponent(reference)} onClick={async()=>{try{setError('');await file(reference);}catch(e){setError(e.message);}}}>↓ {label}</button>)}{error&&<span className="error-text" role="alert">{error}</span>}</div>}<UserText text={prompt?.text??text} onFile={file} pending={item.optimistic}/>{item.content?.some(isImageBlock)&&<div className="user-images">{item.content.filter(isImageBlock).map((c,i)=><Media key={c.path||c.url||i} source={imageSource(c)} label="附加图片" onFile={file}/>)}</div>}{item.content?.filter(c=>['mention','skill'].includes(c.type)).map((c,i)=><span className="mention-chip" key={i}>@{c.name||c.path}</span>)}</div><div className="message-copy">{onEdit&&!item.optimistic&&item.turnId&&Array.isArray(item.content)&&item.content.some(p=>p.type==='text')&&<button className="edit-user" title="编辑提问" aria-label="编辑提问" onClick={()=>onEdit(item)}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15.5 5.5 3 3M4 20l4.5-1 12-12a2.5 2.5 0 0 0-3.5-3.5l-12 12Z"/></svg>编辑</button>}<CopyButton text={prompt?.text??text} label="复制用户消息"/></div></article>;
 if(item.type==='agentMessage')return <article data-message-id={item.id} className={'message assistant '+(item.phase==='commentary'?'commentary':'')}><RichText text={text} onFile={file} onOpenThread={onOpenThread} sources={sources}/>{item.questions?.length>0&&<QuestionCards questions={item.questions} onCompose={onCompose}/>}<div className="message-actions"><CopyButton text={text} label="复制回复"/></div>{item.memoryCitation&&<details className="memory-sources"><summary>参考了记忆</summary>{item.memoryCitation.entries?.map((entry,i)=><div className="memory-source" key={i}><code>{entry.path}:{entry.lineStart}{entry.lineEnd!==entry.lineStart?'–'+entry.lineEnd:''}</code><p>{entry.note}</p></div>)}{onOpenThread&&item.memoryCitation.threadIds?.map(id=><button key={id} onClick={()=>onOpenThread(id)}>打开来源聊天 ↗</button>)}</details>}</article>;
 if(item.type==='reasoning')return <details className="activity reasoning"><summary><span className="activity-dot"/>思考过程<Status item={item}/></summary><RichText text={item.summary?.map(x=>typeof x==='string'?x:x.text).join('\n\n')||item.summaryText||item.content?.map(x=>typeof x==='string'?x:x.text).join('\n\n')||item.reasoningText||(streaming&&item.completedAtMs==null&&!['completed','failed','interrupted'].includes(item.status)?'正在思考…':'未提供思考摘要。')}/></details>;
 if(item.type==='plan'||item.type==='turnPlan')return <section className="module-card plan-card"><header className="module-toolbar"><strong>计划</strong><Status item={item}/>{item.plan&&<span>{item.plan.filter(x=>x.status==='completed').length} / {item.plan.length}</span>}</header>{item.explanation&&<p>{item.explanation}</p>}{item.plan?<ol className="plan-steps">{item.plan.map((step,i)=><li key={i} className={'step-'+step.status}><span className="step-marker">{step.status==='completed'?'✓':['inProgress','in_progress'].includes(step.status)?'◉':i+1}</span><span>{step.step}</span><small>{statusText(step.status)}</small></li>)}</ol>:<RichText text={text} onFile={file}/>}</section>;
 if(item.type==='fileChange'||item.type==='turnDiff')return <details className="module-card change-card"><summary><strong>{item.type==='turnDiff'?'本回合文件差异':`修改了 ${item.changes?.length||0} 个文件`}</strong><Status item={item}/></summary>{item.type==='turnDiff'?<Diff text={item.diff}/>:<FileChanges changes={item.changes}/>}</details>;
 if(item.type==='webSearch')return <details className="module-card search-card" open><summary><span className="module-symbol">⌕</span><strong>{{openPage:'打开网页',findInPage:'查找网页内容'}[item.action?.type]||'搜索网页'}</strong><Status item={item}/></summary><div className="search-queries">{(item.action?.queries||[item.action?.query||item.query]).filter(Boolean).map((q,i)=><span key={i}>{q}</span>)}</div>{safeUrl(item.action?.url)&&<a href={item.action.url} target="_blank" rel="noopener noreferrer">{item.action.url}</a>}{item.action?.pattern&&<p>{item.action.pattern}</p>}<SearchResults results={item.results}/></details>;
 if(item.type==='imageView')return <Media source={item.path} label="查看的图片" onFile={file}/>;
 if(item.type==='imageGeneration')return <section className="module-card generation-card"><header className="module-toolbar"><strong>生成图片</strong><Status item={item}/></header>{item.failure?<p className="error-text">{item.failure.message||JSON.stringify(item.failure)}</p>:item.savedPath||item.result?<Media source={item.savedPath||imageUrl(item.result)||`data:image/png;base64,${item.result}`} label="生成的图片" onFile={file}/>:<p className="module-muted">{item.fileId?'此图片保存在客户端附件库，请在本机 Codex 中查看。':'正在生成…'}</p>}{item.revisedPrompt&&<details><summary>图片描述</summary><RichText text={item.revisedPrompt}/></details>}</section>;
 if(item.type==='collabAgentToolCall'||item.type==='subAgentActivity')return <section className="module-card agent-card"><header className="module-toolbar"><strong>{item.type==='subAgentActivity'?'子代理动态':'子代理协作'}</strong><Status item={item}/></header>{item.prompt&&<RichText text={item.prompt}/>}<div className="agent-grid">{agentEntries(item,threads).map(agent=><div className="agent-row" key={agent.id}><span className="agent-avatar">◇</span><div><strong>{agent.name}</strong><small>{agent.role} {agent.model&&modelLabel(agent.model,models)} {['active','running'].includes(agent.status)&&<span className="running-dot" aria-label="正在运行"/>} {statusText(agent.status)}</small>{agent.message&&<RichText text={agent.message}/>}</div>{onOpenThread&&<button onClick={()=>onOpenThread(agent.id)}>查看会话 ↗</button>}</div>)}</div></section>;
 if(['contextCompaction','sleep','enteredReviewMode','exitedReviewMode','hookPrompt'].includes(item.type))return <details className="activity system-activity"><summary>{{contextCompaction:'已整理上下文',sleep:`等待 ${formatDuration(item.durationMs)}`,enteredReviewMode:'开始代码审查',exitedReviewMode:'代码审查完成',hookPrompt:'启动钩子反馈'}[item.type]}</summary>{(item.review||item.fragments)&&<RichText text={item.review||item.fragments.map(x=>x.text).join('\n')}/>}</details>;
 if(item.type==='commandExecution'){
  const {label,detail:description}=commandSummary(item);
  return <details className={'module-card command-card '+(item.status==='failed'?'failed':'')} onToggle={expand}><summary><span className="module-symbol">›_</span><span className="module-title"><strong>{label}</strong><span>{description}</span></span><Status item={item}/></summary><div className="command-meta">{item.cwd&&<span title={item.cwd}>{item.cwd}</span>}{item.processId&&<span>进程 {item.processId}</span>}</div><CodeBlock language="bash" text={item.command||''}/>{busy?<p role="status">正在读取完整输出…</p>:error?<p className="error-text">{error}<button onClick={read}>重试</button></p>:item.outputDeferred?<button onClick={read}>读取完整输出</button>:<div className="terminal-output"><div className="module-toolbar"><span>输出</span><CopyButton text={item.aggregatedOutput||''}/></div><pre tabIndex={0}>{(item.aggregatedOutput||'').replace(/\x1b\[[0-9;?]*[A-Za-z]/g,'')||'（无输出）'}</pre></div>}{item.terminalInput&&<details><summary>终端输入</summary><pre>{item.terminalInput}</pre></details>}{item.exitCode!=null&&<footer className={item.exitCode===0?'command-success':'error-text'}>退出码 {item.exitCode}</footer>}</details>;
 }
 if(['mcpToolCall','dynamicToolCall','functionCallOutput'].includes(item.type))return <details className={'module-card tool-card '+(item.status==='failed'?'failed':'')} onToggle={expand}><summary><span className="module-symbol">◇</span><span className="module-title"><strong>{item.tool||item.name||'工具结果'}</strong><span>{item.server||item.namespace||''}</span></span><Status item={item}/></summary>{busy?<p role="status">正在读取完整结果…</p>:error?<p className="error-text">{error}<button onClick={read}>重试</button></p>:item.outputDeferred?<button onClick={read}>读取完整结果</button>:<ToolResult item={item} onFile={file} onOpenThread={onOpenThread} separateImages={separateImages&&!detail}/>}</details>;
 return <details className="module-card"><summary>{item.type==='error'?'执行错误':item.type||'消息'}<Status item={item}/></summary><DataView value={item}/></details>;
}
