import {desktopPrompt} from '../shared/file-references.cjs';
import {delegation} from './thread-message.js';
export function agentInfo(thread){
 const source=thread?.source?.subAgent,spawn=source?.thread_spawn;
 if(!thread?.parentThreadId&&!source)return null;
 return {parentId:thread.parentThreadId||spawn?.parent_thread_id||null,name:thread.agentNickname||spawn?.agent_nickname||null,role:thread.agentRole||spawn?.agent_role||null,path:spawn?.agent_path||null};
}
export const mainThreads=threads=>threads.filter(thread=>!agentInfo(thread));
export function threadPreview(thread){
 const text=thread?.preview||'',prompt=desktopPrompt(text);
 return prompt?(prompt.text||prompt.files[0].label):delegation(text)?.text||text;
}
export const threadTitle=thread=>agentInfo(thread)?.name||thread?.name||thread?.title||threadPreview(thread).split('\n')[0]?.slice(0,80)||agentInfo(thread)?.path||'新聊天';
export function threadTree(threads){
 const ids=new Set(threads.map(t=>t.id)),children=new Map(),rows=[],seen=new Set();
 for(const thread of threads){const parent=agentInfo(thread)?.parentId;if(parent&&ids.has(parent)){if(!children.has(parent))children.set(parent,[]);children.get(parent).push(thread);}}
 const visit=(thread,depth)=>{if(seen.has(thread.id))return;seen.add(thread.id);rows.push({thread,depth});for(const child of children.get(thread.id)||[])visit(child,depth+1);};
 for(const thread of threads)if(!ids.has(agentInfo(thread)?.parentId))visit(thread,0);
 for(const thread of threads)if(!seen.has(thread.id))visit(thread,0);
 return rows;
}
export function agentEntries(item,threads=[]){
 return (item.receiverThreadIds||[item.agentThreadId]).filter(Boolean).map(id=>{
  const thread=threads.find(t=>t.id===id),info=agentInfo(thread),state=item.agentsStates?.[id];
  return {id,name:info?.name||thread?.name||item.agentPath||id,role:info?.role,model:item.model,
   status:thread?.status?.type||state?.status||({started:'running',interacted:'running'}[item.kind]||item.kind),message:state?.message};
 });
}
