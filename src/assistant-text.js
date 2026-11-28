// Heartbeat replies carry notification metadata around user-facing Markdown.
// Keep the reply body; use the last notification as a fallback for an otherwise
// empty reply. Code examples and unrecognized XML remain ordinary text.
export function assistantText(text='',{streaming=false}={}) {
 const output=[];let fence=null,heartbeat=null,notification=null;
 const finish=()=>{
  const raw=heartbeat.join('\n');
  const decision=/<decision>\s*(NOTIFY|DONT_NOTIFY)\s*<\/decision>/i.exec(raw);
  if(decision){
   const message=/<message>\s*([\s\S]*?)\s*<\/message>/i.exec(raw)?.[1]?.trim()||'';
   notification={decision:decision[1].toUpperCase(),message:/^<!\[CDATA\[([\s\S]*)\]\]>$/.exec(message)?.[1]?.trim()??message};
  }else output.push(raw);
  heartbeat=null;
 };
 for(const line of text.split('\n')) {
  if(heartbeat){heartbeat.push(line);if(/<\/heartbeat>\s*$/i.test(line))finish();continue;}
  if(fence){output.push(line);if(new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`).test(line))fence=null;continue;}
  const marker=/^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if(marker){fence=marker[1];output.push(line);continue;}
  if(/^ {0,3}<heartbeat>/i.test(line)){heartbeat=[line];if(/<\/heartbeat>\s*$/i.test(line))finish();continue;}
  if(streaming&&line.trim().startsWith('<')&&'<heartbeat>'.startsWith(line.trim().toLowerCase()))continue;
  output.push(line);
 }
 if(heartbeat&&!streaming)output.push(...heartbeat);
 const visible=output.join('\n');
 if(!notification)return visible;
 return visible.trim()||(notification.decision==='NOTIFY'?notification.message:'');
}
