// Some providers echo a command response as assistant prose. Only recognise
// a leading native command envelope, never JSON in the middle of a reply.
const header=/^\{"content"\s*:\s*"Chunk ID: [\da-f]+\\nWall time: [\d.]+ seconds\\nProcess exited with code -?\d+\\n(?:Original token count: \d+\\n)?Output:\\n/i;
export function unpackToolEcho(text,{streaming=false}={}){
 let rest=text.trimStart(),outputs=[];
 while(header.test(rest)){
  const start=rest.match(header)[0].length;
  const end=rest.slice(start).match(/(?:\\?")error\\?":\s*null,\s*\\?"stdout\\?":\s*\\?"\\?",\s*\\?"stderr\\?":\s*\\?"\\?"\}/);
  // Truncated responses may lose the closing quote and run directly
  // into the final answer. Keep everything after the structured payload.
  const newline=rest.indexOf('\n',start);
  let cut=end && (newline<0||start+end.index<newline)?start+end.index+end[0].length:0;
  if(!cut){
   const output=rest.slice(start);
   const close=/[}\]]\\n(?=[^\s{}\[\]"\\])/.exec(output);
   if(close&&/^[{\[]/.test(output)){
    cut=start+close.index+3;
   }
  }
  if(!cut){
   if(streaming)return {outputs,text:''};
   break;
  }
  const raw=rest.slice(0,cut);
  let value;
  try{value=JSON.parse(raw).content;}catch{
   try{value=JSON.parse('"'+raw.slice(start).replace(/(?:",|,)\\?"error\\?":.*$/,'').replace(/\\n$/,'')+'"');}catch{value=raw;}
  }
  outputs.push(value);
  rest=rest.slice(cut).trimStart();
 }
 return {outputs,text:outputs.length?rest:text};
}
export function presentMessages(items,activeTurn){
 const result=[];
 for(const item of items){
  if(item.type!=='agentMessage'||!item.text?.trimStart().startsWith('{"content"')){result.push(item);continue;}
  const {outputs,text}=unpackToolEcho(item.text,{streaming:!!activeTurn&&item.turnId===activeTurn});
  outputs.forEach((output,i)=>result.push({type:'functionCallOutput',tool:'命令输出',echo:true,output,turnId:item.turnId,id:item.id+'-echo-'+i}));
  if(text||item.questions?.length||item.memoryCitation)result.push({...item,text});
 }
 return result;
}
