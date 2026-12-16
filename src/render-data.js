export const localReference = value => /^(?:\/|[a-zA-Z]:[\\/])/.test(value || '');
export const safeUrl = value => {
 if(typeof value!=='string'||!/^https?:\/\//i.test(value))return null;
 try{return new URL(value).href;}catch{return null;}
};
export const imageUrl = value => safeUrl(value) || (/^data:image\/(?:png|jpeg|gif|webp|avif);base64,/i.test(value || '') ? value : null);
export const formatDuration = ms => ms == null ? '' : ms < 1000 ? `${ms} ms` : ms < 60000 ? `${(ms / 1000).toFixed(1)} 秒` : `${Math.floor(ms / 60000)} 分 ${Math.round(ms % 60000 / 1000)} 秒`;
export const statusText = status => ({active:'正在运行',idle:'已就绪',notLoaded:'未加载',systemError:'系统错误',inProgress:'进行中',completed:'已完成',failed:'失败',declined:'已拒绝',interrupted:'已停止',cancelled:'已取消',pending:'待处理',in_progress:'进行中',running:'进行中',errored:'失败',shutdown:'已结束'})[status] || status || '';

export function diffLines(diff = '', changeKind) {
 // Native add/delete entries contain the complete file, without unified-diff prefixes.
 if(changeKind==='add'||changeKind==='delete'){
  if(!diff)return [];
  const lines=diff.replace(/\r\n/g,'\n').split('\n');if(lines.at(-1)==='')lines.pop();
  return lines.map((text,i)=>changeKind==='add'?{text:'+'+text,kind:'add',next:i+1}:{text:'-'+text,kind:'remove',old:i+1});
 }
 let old = null, next = null;
 return diff.replace(/\r\n/g,'\n').split('\n').map(text => {
  const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
  if(hunk){old=Number(hunk[1]);next=Number(hunk[2]);return {text,kind:'hunk'};}
  if(/^(?:diff |index |--- |\+\+\+ |\\ No newline)/.test(text))return {text,kind:'meta'};
  if(text.startsWith('+'))return {text,kind:'add',next:next==null?null:next++};
  if(text.startsWith('-'))return {text,kind:'remove',old:old==null?null:old++};
  if(text.startsWith(' '))return {text,kind:'context',old:old==null?null:old++,next:next==null?null:next++};
  return {text,kind:'meta'};
 });
}

export function searchResults(results) {
 const found=[],seen=new Set();
 const visit=value=>{
  if(!value||typeof value!=='object'||value.deleted===true)return;
  if(Array.isArray(value)){value.forEach(visit);return;}
  const row={...value,...(value.item||{})},url=safeUrl(row.url||row.link||row.source_url);
  const string=(...values)=>values.find(x=>typeof x==='string'&&x)||'';
  if(url&&!seen.has(url)){seen.add(url);found.push({url,title:string(row.title,row.display_title,row.name,url),snippet:string(row.snippet,row.description,row.text),ref:string(row.reference_id,row.ref_id,row.id)});}
  for(const key of ['results','entries','sources','search_result_groups','supporting_websites','domains','sub_domains'])if(value[key])visit(value[key]);
 };
 visit(results);return found;
}

// Parse only complete block directives, leaving fenced examples and incomplete streamed text intact.
export function messageBlocks(text = '') {
 const blocks=[];let plain=[],fence=null,code=[],info='',plan=null;
 const flush=()=>{if(plain.length){blocks.push({type:'markdown',text:plain.join('\n')});plain=[];}};
 for(const line of text.split('\n')){
  const marker=/^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if(fence){if(new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`).test(line)){blocks.push({type:'code',language:info.split(/\s/)[0].toLowerCase(),text:code.join('\n'),complete:true});fence=null;code=[];}else code.push(line);continue;}
  if(plan!==null){if(line.trim()==='</proposed_plan>'){blocks.push({type:'plan',text:plan.join('\n')});plan=null;}else plan.push(line);continue;}
  if(marker){flush();fence=marker[1];info=marker[2].trim();continue;}
  if(line.trim()==='<proposed_plan>'){flush();plan=[];continue;}
  const media=/^\s*!\[([^\]]*)\]\((?:<([^>]+)>|([^\s)]+))\)\s*$/.exec(line);
  if(media){flush();blocks.push({type:'media',source:media[2]||media[3],label:media[1]||'图片'});continue;}
  const visual=/^\s*\uE200visualize\uE202([^\uE201]+)\uE201\s*$/.exec(line);
  if(visual){try{const value=visual[1].startsWith('{')?JSON.parse(visual[1]):{path:visual[1]};if(typeof value.path==='string'&&localReference(value.path)){flush();blocks.push({type:'visualization',path:value.path,title:typeof value.title==='string'?value.title:undefined,wide:value.mode==='wide'||value.wide===true});continue;}}catch{}}
  const directive=/^\s*::([\w-]+)\{(.*)\}\s*$/.exec(line);
  if(directive&&directive[1]!=='codex-file-citation'){const attributes={};for(const m of directive[2].matchAll(/(\w+)="((?:\\.|[^"\\])*)"/g)){try{attributes[m[1]]=JSON.parse('"'+m[2]+'"');}catch{attributes[m[1]]=m[2];}}flush();blocks.push({type:'directive',name:directive[1],attributes,raw:line});continue;}
  plain.push(line);
 }
 flush();if(fence)blocks.push({type:'code',language:info.split(/\s/)[0].toLowerCase(),text:code.join('\n'),complete:false});
 if(plan!==null)blocks.push({type:'plan',text:plan.join('\n')});
 return blocks;
}
