// Thread snapshots may describe disk state from before a live notification.
export class ThreadActivity {
 constructor(){this.reset();}
 reset(){this.threads=new Map();this.completed=new Set();}
 observe({method,params:p={}}){
  const id=p.threadId||p.thread?.id;if(!id)return false;
  const turnId=p.turn?.id||p.turnId,key=id+':'+turnId,previous=this.threads.get(id);
  let value;
  if(method==='thread/name/updated')value={name:p.threadName??null};
  else if(method==='thread/status/changed'&&p.status)value={status:p.status,turnId:p.status.type==='active'?previous?.turnId:null};
  else if(method==='turn/started'&&turnId&&!this.completed.has(key))value={status:{type:'active',activeFlags:[]},turnId};
  else if(method==='turn/completed'){
   if(turnId)this.completed.add(key);
   if(this.completed.size>512)this.completed.delete(this.completed.values().next().value);
   if(previous?.turnId&&turnId&&previous.turnId!==turnId)return false;
   value={status:{type:'idle'},turnId:null};
  }
  if(!value)return false;
  this.threads.delete(id);this.threads.set(id,{...previous,...value});
  if(this.threads.size>512)this.threads.delete(this.threads.keys().next().value);
  return true;
 }
 applyThread(thread){
  const live=this.threads.get(thread.id);if(!live)return thread;
  const {turnId,...metadata}=live;return {...thread,...metadata};
 }
 apply(threads){return threads.map(thread=>this.applyThread(thread));}
}
