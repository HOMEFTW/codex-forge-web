import {useEffect,useRef,useState} from 'react';

export function viewingLatest(el,visibility){
 return visibility==='visible'&&el.clientHeight>0&&el.scrollHeight-el.scrollTop-el.clientHeight<=36;
}
// Tie each receipt to the exact history load. Never retry against a newer revision.
export function useReadReceipt({call,scrollRef,enabled,selected,ready,setThreads,refresh}){
 const [seen,setSeen]=useState(null);
 const last=useRef(null),refreshRef=useRef(refresh);
 refreshRef.current=refresh;
 useEffect(()=>{
  const el=scrollRef.current;
  if(!enabled||!ready||!el||!seen?.state?.firstUnread||selected!==seen.threadId)return;
  const {threadId,state}=seen;
  let pending=0,cancelled=false;
  const attempt=()=>{
   if(!viewingLatest(el,document.visibilityState)||last.current===seen)return;
   last.current=seen;
   call('thread/readState/update',{threadId,expectedRevision:state.revision,operation:{type:'read'}}).then(({readState})=>{
    if(!cancelled&&readState)setThreads(rows=>applyReadState(rows,threadId,readState,state.revision));
   }).catch(()=>{if(!cancelled)void refreshRef.current().catch(()=>{});});
  };
  const schedule=()=>{clearTimeout(pending);pending=setTimeout(attempt,350);};
  schedule();el.addEventListener('scroll',schedule);document.addEventListener('visibilitychange',schedule);
  return()=>{cancelled=true;clearTimeout(pending);el.removeEventListener('scroll',schedule);document.removeEventListener('visibilitychange',schedule);};
 },[enabled,ready,selected,seen,scrollRef,call,setThreads]);
 return setSeen;
}
export function applyReadState(rows,id,readState,expected){
 return rows.map(t=>t.id===id&&(!expected||!t.readState||t.readState.revision===expected)?{...t,readState}:t);
}
