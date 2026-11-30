const rank={offer:0,pending:1,suggestion:2,accepted:3,error:3,idle:4};
const identity=s=>({threadId:s.threadId,ticket:s.ticket,generation:s.generation});
export class PredictionClient {
 constructor(call,onChange){this.call=call;this.onChange=onChange;this.threadId=null;this.revision=0;this.snapshot=null;this.started=new Set();this.dismissed=new Set();this.generation=-1;}
 publish(value){this.snapshot=value;this.onChange(value);}
 remember(set,ticket){if(ticket)set.add(ticket);if(set.size>256)set.delete(set.values().next().value);}
 context(threadId){
  if(threadId===this.threadId)return;
  this.remember(this.dismissed,this.snapshot?.ticket);
  this.threadId=threadId;const revision=++this.revision;this.publish(null);this.binding=!!threadId;this.buffer=[];this.generation=-1;
  void this.call('prediction',{action:'context',threadId}).then(state=>{
   if(revision!==this.revision)return;
   this.binding=false;this.receive(state);for(const event of this.buffer)this.receive(event);this.buffer=[];
  }).catch(error=>{if(revision===this.revision){this.binding=false;this.fail(error);}});
 }
 reset(){this.threadId=null;this.revision++;this.binding=false;this.buffer=[];this.generation=-1;this.publish(null);}
 event(state){if(this.binding){this.buffer.push(state);return;}this.receive(state);}
 receive(state){
  if(!this.threadId||state?.threadId!==this.threadId||!Number.isInteger(state.generation)||state.generation<this.generation)return;
  if(state.ticket&&this.dismissed.has(state.ticket))return;
  if(state.generation===this.generation&&this.snapshot&&(rank[state.phase]??0)<(rank[this.snapshot.phase]??0))return;
  this.generation=state.generation;this.publish(state);
  if(state.phase!=='offer'||!state.ticket||this.started.has(state.ticket))return;
  this.remember(this.started,state.ticket);const revision=this.revision;
  void this.call('prediction',{action:'ready',...identity(state),expectedText:''}).then(result=>{
   if(revision===this.revision)this.receive(result);
  }).catch(error=>{if(revision===this.revision&&!this.dismissed.has(state.ticket))this.fail(error);});
 }
 fail(error){
  if(!this.threadId)return;
  if(['PREDICTION_STALE','PREDICTION_CANCELLED'].includes(error.code)){this.publish(null);return;}
  this.publish({phase:'error',error:{message:error.message||'提示词预测暂时不可用'}});
 }
 dismiss(){
  const state=this.snapshot;this.remember(this.dismissed,state?.ticket);this.publish(null);
  if(state?.ticket)void this.call('prediction',{action:'dismiss',...identity(state)}).catch(()=>{});
 }
 async accept(){
  const state=this.snapshot;if(state?.phase!=='suggestion'||!state.text||state.accepting)return null;
  const revision=this.revision;this.publish({...state,accepting:true});
  try{
   const result=await this.call('prediction',{action:'accept',...identity(state),expectedText:''});
   if(revision!==this.revision||this.dismissed.has(state.ticket)||result.threadId!==state.threadId||result.ticket!==state.ticket||result.generation!==state.generation)return null;
   this.remember(this.dismissed,state.ticket);this.publish(null);return result.text;
  }catch(error){if(revision===this.revision&&!this.dismissed.has(state.ticket))this.fail(error);return null;}
 }
}
