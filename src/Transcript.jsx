import React,{useEffect,useState} from 'react';
import TranscriptItem from './TranscriptItem.jsx';
import {delegation} from './thread-message.js';
import {messageText} from './history.js';

const intermediateTypes=new Set(['reasoning','commandExecution','fileChange','mcpToolCall','dynamicToolCall','webSearch','collabAgentToolCall','subAgentActivity','imageView','plan','turnPlan','turnDiff','contextCompaction','functionCall','functionCallOutput']);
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
function ProcessGroup({group,running,renderItem}){
 const [open,setOpen]=useState(running);
 useEffect(()=>setOpen(running),[running]);
 const failed=group.items.some(item=>item.error||['failed','errored'].includes(item.status));
 return <details className="turn-process" open={open}><summary onClick={event=>{event.preventDefault();setOpen(value=>!value);}} aria-label={open?'收起处理过程':'展开处理过程'}>{running&&<span className="running-dot"/>}<span>处理过程</span><small>{group.items.length} 项</small>{failed&&<small className="error-text">含失败记录</small>}<span className="process-chevron" aria-hidden="true">⌄</span></summary><div className="turn-process-items">{group.items.map(renderItem)}</div></details>;
}
export default function Transcript({items,activeTurn,...props}){
 const renderItem=item=><TranscriptItem key={item.id} item={item} streaming={!!activeTurn&&item.turnId===activeTurn} {...props}/>;
 return groupTranscript(items).map(group=>group.items?<ProcessGroup key={group.key} group={group} running={!!activeTurn&&group.turnId===activeTurn} renderItem={renderItem}/>:renderItem(group.item));
}
