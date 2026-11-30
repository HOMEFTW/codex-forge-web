export const modelId=model=>model?.model||model?.id||'';

// Decoding is only for labels. Requests always use the original modelId.
export function modelAlias(value){
 const match=/^forge-source\/([a-f0-9]{24})\/([A-Za-z0-9_-]+)$/.exec(value||'');
 if(!match)return null;
 try{return {id:match[1],model:new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(match[2].replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))) };}catch{return null;}
}
export function modelSource(entry){
 const alias=modelAlias(modelId(entry));if(!alias)return null;
 if(entry.modelSource)return entry.modelSource;
 const suffix=' · '+alias.model,name=entry.displayName?.endsWith(suffix)?entry.displayName.slice(0,-suffix.length):'来源 '+alias.id.slice(0,6);
 return {...alias,name};
}
export function modelGroups(models){
 const groups=new Map();
 for(const model of models.filter(m=>!m.hidden)){
  const source=modelSource(model),id=source?.id||'default';
  if(!groups.has(id))groups.set(id,{id,name:source?.name||'默认来源',models:[]});
  groups.get(id).models.push(model);
 }
 const result=[...groups.values()];
 for(const group of result){const same=[...groups.values()].filter(g=>g.name===group.name);if(same.length>1)for(const [index,entry] of same.entries())entry.name+='（'+(index+1)+'）';}
 return result;
}
export function modelLabel(value,models=[],groups){
 const entry=models.find(m=>modelId(m)===value),source=entry&&modelSource(entry);
 if(source){const group=(groups||modelGroups(models)).find(g=>g.id===source.id);return (group?.name||source.name)+' · '+source.model;}
 if(entry)return entry.displayName||modelId(entry);
 const alias=modelAlias(value);return alias?'来源 '+alias.id.slice(0,6)+' · '+alias.model:value||'选择模型';
}
export function modelTiers(model){
 return [{id:'default',name:'标准'},...(model?.serviceTiers?.length?model.serviceTiers:model?.additionalSpeedTiers?.map(id=>({id,name:id}))||[])].filter((v,i,a)=>a.findIndex(x=>x.id===v.id)===i);
}
export function modelSettings(model,{effort,tier}){
 const efforts=model.supportedReasoningEfforts||[],tiers=modelTiers(model);
 return {model:modelId(model),effort:efforts.some(e=>e.reasoningEffort===effort)?effort:model.defaultReasoningEffort||efforts[0]?.reasoningEffort||'medium',tier:tiers.some(t=>t.id===tier)?tier:tiers.some(t=>t.id===model.defaultServiceTier)?model.defaultServiceTier:'default'};
}
