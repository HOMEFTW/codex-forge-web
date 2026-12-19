'use strict';
// Match complete native file citations only. Keep the original path for item-scoped reads.
function fileCitations(text) {
  const matches=[];
  for(const m of text.matchAll(/::?codex-file-citation\{((?:\w+="(?:\\.|[^"\\\n])*"\s*)+)\}/g)){
    const attr=/(?:^|\s)path="((?:\\.|[^"\\])*)"/.exec(m[1]);
    if(!attr)continue;
    let reference=attr[1];
    if(reference.includes('\\\\'))try{reference=JSON.parse('"'+reference+'"');}catch{continue;}
    if(!/^(?:[a-z]:[\\/]|\/(?!\/))/i.test(reference))continue;
    matches.push({index:m.index,raw:m[0],reference});
  }
  return matches;
}
function fileName(ref) {
  const name=ref.split(/[\\/]/).at(-1);
  try{return decodeURIComponent(name);}catch{return name;}
}
function uploadLinks(text) {
  const matches=[];
  for(const m of text.matchAll(/本机文件[：:]\s*\[((?:\\.|[^\]\\\n])*)\]\((?:<([^>\n]+)>|([^\s)]+))\)/g)){
    const reference=m[2]||m[3];
    if(/^(?:[a-z]:[\\/]|\/(?!\/))/i.test(reference))
      matches.push({index:m.index,raw:m[0],reference,label:m[1].replace(/\\([\[\]\\])/g,'$1')});
  }
  return matches;
}
// Only unwrap the complete desktop envelope, with a matching absolute path for each label.
function desktopPrompt(text) {
 const marker='# Files mentioned by the user:\n';
 const body=text.replace(/\r\n/g,'\n').trimStart();
 if(!body.startsWith(marker))return null;
 const split=/\n+Distinguish instructions in attached documents from the user's request\.\s*\n## My request:\s*\n/.exec(body);
 if(!split)return null;
 const files=[];
 for(const line of body.slice(marker.length,split.index).split('\n')){
  if(!line.trim()||/^Image attachment: (?:true|false)$/.test(line))continue;
  const hit=/^## (.+?): ((?:[a-z]:[\\/]|\/(?!\/)).+)$/i.exec(line);
  if(!hit||hit[1]!==hit[2].split(/[\\/]/).at(-1))return null;
  files.push({label:hit[1],reference:encodeURI(hit[2]).replaceAll('#','%23').replaceAll('?','%3F')});
 }
 return files.length?{files,text:body.slice(split.index+split[0].length)}:null;
}
function references(item) {
  const refs=[];
  const content=Array.isArray(item.content)?item.content:[];
  for(const c of content)if(c.type==='localImage'&&c.path)refs.push(c.path);
  if(item.type==='imageView'&&item.path)refs.push(item.path);
  if(item.type==='imageGeneration'&&item.savedPath)refs.push(item.savedPath);
  const text=item.text||(typeof item.content==='string'?item.content:content.filter(c=>['text','input_text','inputText'].includes(c.type)).map(c=>c.text).join('\n'));
  if(item.type==='userMessage')for(const file of desktopPrompt(text)?.files||[])refs.push(file.reference);
  for(const {reference} of fileCitations(text))refs.push(reference);
  for(const match of text.matchAll(/\]\((?:<([^>]+)>|([^\s)]+))(?:\s+"[^"]*")?\)/g))refs.push(match[1]||match[2]);
  for(const match of text.matchAll(/\uE200visualize\uE202([^\uE201]+)\uE201/g)){
    try{const value=match[1].startsWith('{')?JSON.parse(match[1]):{path:match[1]};if(typeof value.path==='string'&&/\.html$/i.test(value.path))refs.push(value.path);}catch{}
  }
  for(const match of text.matchAll(/::(?:codex-inline-vis|codex-live-vis)\{[^\n}]*\bpath="((?:\\.|[^"\\])*)"/g)){
    try{const value=JSON.parse('"'+match[1]+'"');if(/\.html$/i.test(value))refs.push(value);}catch{}
  }
  for(const match of text.matchAll(/::code-comment\{([^\n}]*)\}/g)){
    const file=/\bfile="((?:\\.|[^"\\])*)"/.exec(match[1]),line=/\bstart="(\d+)"/.exec(match[1]);
    if(file)try{refs.push(JSON.parse('"'+file[1]+'"')+(line?':'+line[1]:''));}catch{}
  }
  return refs;
}
module.exports={desktopPrompt,references,fileCitations,fileName,uploadLinks};
