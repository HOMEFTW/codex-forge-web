// Match the desktop delegation envelope exactly; embedded examples remain text.
const envelope=/^<codex_delegation>\s*<source_thread_id>([^<]*)<\/source_thread_id>\s*(?:<source_orbit_id>([^<]*)<\/source_orbit_id>\s*)?<input>([\s\S]*)<\/input>\s*<\/codex_delegation>$/;
const content=/^<codex_delegation_content version="1">\s*<source_orbit_id>([^<]*)<\/source_orbit_id>\s*<task>([^<]*)<\/task>\s*<\/codex_delegation_content>$/;
const decode=text=>text.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
export function delegation(text){
 const match=envelope.exec(text.trim());if(!match)return null;
 const inner=content.exec(match[3].trim());if(inner&&match[2]!=null||!inner&&match[3].includes('<'))return null;
 return {threadId:decode(match[1].trim()),text:decode(inner?inner[2]:match[3].trim())};
}
export function receivedToolMessage(item){
 if(item.type!=='functionCallOutput'||item.name!=='send_message_to_thread'||item.namespace!=='codex_app'||typeof item.output!=='string')return null;
 return delegation(item.output);
}
export function sentThreadMessage(item){
 if(!['mcpToolCall','dynamicToolCall'].includes(item.type))return null;
 const tool=item.tool||item.name||'';
 if(!/^(?:(?:mcp__)?codex_app(?:__|\.)|mcp__codex_app__)?send_message_to_thread$/.test(tool))return null;
 let args=item.arguments;if(typeof args==='string'){try{args=JSON.parse(args);}catch{return null;}}
 return typeof args?.prompt==='string'&&typeof args.threadId==='string'?{threadId:args.threadId,text:args.prompt}:null;
}
