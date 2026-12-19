import React,{useEffect,useMemo,useState} from 'react';
import {desktopPrompt} from '../shared/file-references.cjs';
import {messageText} from './history.js';
import {delegation} from './thread-message.js';
import {assistantText} from './assistant-text.js';

export function positions(items){
 const anchors=[];
 for(const item of items){
  const question=item.type==='userMessage';
  if(!question&&(item.type!=='agentMessage'||item.phase==='commentary'))continue;
  const text=messageText(item);
  if(question&&delegation(text))continue;
  const prompt=question?desktopPrompt(text):null;
  const title=question?(prompt?.text||prompt?.files[0].label||text||'图片'):assistantText(text).replace(/^#{1,6}\s+/,'');
  if(!title?.trim())continue;
  anchors.push({id:item.id,question,label:(question?'提问 · ':'回答 · ')+title.trim().replace(/\s+/g,' ').slice(0,90)});
 }
 return anchors;
}

export default function MessageRail({items,scrollRef,autoScroll,more}){
 const anchors=useMemo(()=>positions(items),[items]);
 const [active,setActive]=useState(null);
 useEffect(()=>{
  const el=scrollRef.current;if(!el)return;
  let frame;
  const measure=()=>{
   frame=0;
   const y=el.getBoundingClientRect().top+el.clientHeight*.3;
   const nodes=[...el.querySelectorAll('[data-message-id]')].filter(n=>!n.classList.contains('commentary'));
   const current=el.scrollHeight-el.clientHeight-el.scrollTop<3?nodes.at(-1):nodes.findLast(n=>n.getBoundingClientRect().top<=y)||nodes[0];
   setActive(current?.dataset.messageId);
  };
  const update=()=>{if(!frame)frame=requestAnimationFrame(measure);};
  update();el.addEventListener('scroll',update,{passive:true});
  const observer=new ResizeObserver(update);observer.observe(el);
  return()=>{cancelAnimationFrame(frame);el.removeEventListener('scroll',update);observer.disconnect();};
 },[anchors,scrollRef]);
 function jump(id){
  const target=[...scrollRef.current.querySelectorAll('[data-message-id]')].find(n=>n.dataset.messageId===id);
  if(target){autoScroll.current=false;target.scrollIntoView({block:'start'});setActive(id);}
 }
 if(!anchors.length&&!more)return null;
 return <nav className="message-rail" aria-label="跳转到提问和回答">
  {more&&<button onClick={more} title="加载更早的问答" aria-label="加载更早的问答">↑</button>}
  {anchors.map(({id,question,label})=><button key={id} aria-label={label} title={label} className={question?'rail-question':'rail-answer'} aria-current={active===id?'location':undefined} onClick={()=>jump(id)}><i/><span>{label}</span></button>)}
 </nav>;
}
