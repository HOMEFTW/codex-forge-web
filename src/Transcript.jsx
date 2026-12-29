import React,{useEffect,useId,useState} from 'react';
import TranscriptItem,{commandSummary,ToolImages} from './TranscriptItem.jsx';
import {delegation,receivedToolMessage} from './thread-message.js';
import {messageText} from './history.js';

const intermediateTypes=new Set(['reasoning','commandExecution','fileChange','mcpToolCall','dynamicToolCall','webSearch','collabAgentToolCall','subAgentActivity','imageView','imageGeneration','plan','turnPlan','turnDiff','contextCompaction','functionCall','functionCallOutput']);
const isImage=item=>item.type==='imageView'||item.type==='imageGeneration';
const isTool=item=>['mcpToolCall','dynamicToolCall','functionCall','functionCallOutput'].includes(item.type);
function intermediate(item){
 if(!item.turnId||item.questions?.length)return false;
 if(item.type==='userMessage')return !!delegation(messageText(item));
 return item.type==='agentMessage'?item.phase==='commentary':intermediateTypes.has(item.type);
}
export function groupTranscript(items){
 const groups=[];
 for(const item of items){
  if(!intermediate(item)){groups.push({key:item.id,item});continue;}
  const previous=groups.at(-1);
  if(previous?.items&&previous.turnId===item.turnId)previous.items.push(item);
  else groups.push({key:'process-'+item.id,turnId:item.turnId,items:[item]});
 }
 return groups;
}

function activityLabel(item){
 if(item.type==='commandExecution'){
  const {label,detail}=commandSummary(item);
  return [label,detail].filter(Boolean).join(' ');
 }
 if(receivedToolMessage(item))return '收到会话消息';
 if(isTool(item)){
  const name=item.tool||item.name;
  return [name?'调用 '+name:'调用工具',item.progressMessage].filter(Boolean).join(' · ');
 }
 if(item.type==='webSearch')return [({openPage:'打开网页',findInPage:'查找网页内容'})[item.action?.type]||'搜索网页',item.action?.query||item.query||item.action?.url].filter(Boolean).join(' ');
 if(item.type==='fileChange')return '修改文件 '+(item.changes?.[0]?.path||'');
 return ({reasoning:'思考中',turnPlan:'更新计划',plan:'制定计划',turnDiff:'汇总文件变更',collabAgentToolCall:'子代理协作',subAgentActivity:'子代理动态',contextCompaction:'整理上下文',userMessage:'收到会话消息'})[item.type]||'正在处理';
}

function ProcessGroup({group,live,running,renderItem,onFile}){
 const [open,setOpen]=useState(false),panelId=useId();
 useEffect(()=>{if(!live)setOpen(false);},[live]);
 const visible=item=>isImage(item)||(live&&item.type==='agentMessage'&&item.phase==='commentary');
 const work=group.items.filter(item=>!visible(item));
 const failed=work.some(item=>item.error||item.success===false||['failed','errored'].includes(item.status));
 const latest=group.items.at(-1);
 const showActivity=running&&!visible(latest);
 const label=showActivity?activityLabel(latest):'处理过程';
 return <section className="turn-process" data-live={live||undefined}>
  {work.length>0&&<button className="process-toggle" aria-expanded={open} aria-controls={panelId} onClick={()=>setOpen(value=>!value)}>
   {showActivity&&<span className="running-dot" aria-hidden="true"/>}
   <span className="process-label">{label}</span>
   <small>{work.length} 项</small>
   {failed&&<small className="error-text">含失败记录</small>}
   <svg className="process-chevron" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>
  </button>}
  <div id={panelId} className={open?'turn-process-items':'process-previews'}>
   {group.items.map(item=>visible(item)?renderItem(item):<React.Fragment key={item.id}>
    {open&&renderItem(item,isTool(item))}
    {isTool(item)&&<ToolImages item={item} onFile={onFile}/>}
   </React.Fragment>)}
  </div>
 </section>;
}
export default function Transcript({items,activeTurn,...props}){
 const groups=groupTranscript(items);
 const firstInTurn=new Map();
 for(const item of items)if(!item.synthetic&&item.turnId&&!firstInTurn.has(item.turnId))firstInTurn.set(item.turnId,item.id);
 const current=activeTurn?groups.findLast(group=>group.turnId===activeTurn):null;
 const renderItem=(item,separateImages=false)=><TranscriptItem key={item.id} item={item} streaming={!!activeTurn&&item.turnId===activeTurn} separateImages={separateImages} {...props} onEdit={!activeTurn&&firstInTurn.get(item.turnId)===item.id?props.onEdit:null}/>;
 return <>
  {groups.map(group=>group.items?<ProcessGroup key={group.key} group={group} live={!!activeTurn&&group.turnId===activeTurn} running={group===current} renderItem={renderItem} onFile={props.onFile}/>:renderItem(group.item))}
  {activeTurn&&!current&&<div className="working"><span className="running-dot"/>正在处理<span className="working-pulse">…</span></div>}
 </>;
}
