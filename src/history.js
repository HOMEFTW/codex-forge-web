import {agentInfo} from './subagents.js';

export function loadThreadSession(call,thread) {
  // Live subagents belong to their parent. Inspecting them must not resume them.
  return agentInfo(thread)
    ? call('thread/read',{threadId:thread.id,includeTurns:false})
    : call('thread/resume',{threadId:thread.id,excludeTurns:true});
}

export const unwrapItem = value => value.item ? {...value.item, turnId:value.turnId,outputDeferred:!!value.outputDeferred,startedAtMs:value.startedAtMs??value.item.startedAtMs,completedAtMs:value.completedAtMs??value.item.completedAtMs} : value;
export async function loadHistoryPage(call,threadId,cursor=null) {
  let position=cursor||{},items=[];
  // Deferring native tool output requires selecting a single turn.
  for(let count=0;count<3;count++) {
    if(!position.turnId) {
      const page=await call('thread/turns/list',{threadId,limit:1,itemsView:'summary',sortDirection:'desc',...(position.turnsCursor?{cursor:position.turnsCursor}:{})});
      if(!page.data?.length)return {items,nextCursor:null};
      position={turnId:page.data[0].id,turnsCursor:page.nextCursor||null};
    }
    // Retry only the rejected read, using the same turn and cursor. This also
    // works with older connectors that return complete tool results.
    let page,limit=position.itemLimit||30;
    for(;;){
      try{
        page=await call('thread/items/list',{threadId,turnId:position.turnId,limit,sortDirection:'desc',deferOutput:{commandExecution:true,mcpToolCall:true},...(position.itemCursor?{cursor:position.itemCursor}:{})});
        break;
      }catch(error){
        if(error.code!=='OUTPUT_LIMIT'||limit===1)throw error;
        limit=Math.floor(limit/2);
      }
    }
    items=[...[...(page.data||[])].reverse(),...items];
    if(page.nextCursor)return {items,nextCursor:{...position,itemCursor:page.nextCursor,itemLimit:limit}};
    if(!position.turnsCursor)return {items,nextCursor:null};
    position={turnsCursor:position.turnsCursor};
  }
  return {items,nextCursor:position};
}
export function mergeItems(previous, incoming, prepend = false) {
  const list = prepend ? [...incoming,...previous] : [...previous,...incoming];
  const result = [], indexes = new Map();
  for (const raw of list) { const item = unwrapItem(raw); if (!item.id) continue; if (indexes.has(item.id)) result[indexes.get(item.id)] = {...result[indexes.get(item.id)],...item}; else {indexes.set(item.id,result.length);result.push(item);} }
  return result;
}
export function applyEvent(previous, event) {
  const {method,params:p={}} = event;
  if(method==='turn/plan/updated')return mergeItems(previous,[{id:'turn-plan-'+p.turnId,type:'turnPlan',turnId:p.turnId,plan:p.plan,explanation:p.explanation,synthetic:true}]);
  if(method==='turn/diff/updated')return mergeItems(previous,[{id:'turn-diff-'+p.turnId,type:'turnDiff',turnId:p.turnId,diff:p.diff,synthetic:true}]);
  if(method==='item/mcpToolCall/progress')return mergeItems(previous,[{id:p.itemId,type:'mcpToolCall',turnId:p.turnId,progressMessage:p.message}]);
  if(method==='item/fileChange/patchUpdated')return mergeItems(previous,[{id:p.itemId,type:'fileChange',turnId:p.turnId,changes:p.changes}]);
  if(method==='item/commandExecution/terminalInteraction')return previous.map(item=>item.id===p.itemId?{...item,terminalInput:(item.terminalInput||'')+p.stdin}:item);
  if (method === 'item/started' || method === 'item/completed') {
    const clean = p.item?.type === 'userMessage' ? previous.filter(item => !item.optimistic) : previous;
    return mergeItems(clean, [{...p.item,...(p.item?.type==='reasoning'?{status:method==='item/completed'?'completed':'inProgress'}:{}),turnId:p.turnId,outputDeferred:false,...(method==='item/completed'?{summaryText:undefined,reasoningText:undefined,progressMessage:undefined}:{})}]);
  }
  if(['item/reasoning/summaryTextDelta','item/reasoning/textDelta'].includes(method)){
    const field=method.includes('summaryText')?'summary':'content',index=p.summaryIndex??p.contentIndex??0;
    const prior=previous.find(x=>x.id===p.itemId),parts=[...(prior?.[field]||[])];parts[index]=(parts[index]||'')+(p.delta||'');
    return mergeItems(previous,[{id:p.itemId,type:'reasoning',turnId:p.turnId,[field]:parts}]);
  }
  const field = ['item/agentMessage/delta','item/plan/delta'].includes(method) ? 'text' : method === 'item/commandExecution/outputDelta' ? 'aggregatedOutput' : null;
  if (!field) return previous;
  let found = false;
  const result = previous.map(item => { if (item.id !== p.itemId) return item; found = true; return {...item,[field]:(item[field] || '')+(p.delta || '')}; });
  if (!found) result.push({id:p.itemId,turnId:p.turnId,type:method==='item/plan/delta'?'plan':field==='text'?'agentMessage':'commandExecution',[field]:p.delta || ''});
  return result;
}
export function updateThreadUsage(cache,threadId,usage) { if(threadId)cache.set(threadId,usage); return usage; }
export function getThreadUsage(cache,threadId) { return threadId?cache.get(threadId)??null:null; }

export const messageText = item => item.text || (typeof item.content==='string'?item.content:(item.content||item.contentItems)?.filter(c => ['text','input_text','inputText'].includes(c.type)).map(c => c.text).join('\n')) || '';
