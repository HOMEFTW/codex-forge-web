'use strict';
function references(item) {
  const refs=[];
  for(const c of item.content||[])if(c.type==='localImage'&&c.path)refs.push(c.path);
  if(item.type==='imageView'&&item.path)refs.push(item.path);
  if(item.type==='imageGeneration'&&item.savedPath)refs.push(item.savedPath);
  const text=item.text||item.content?.filter(c=>c.type==='text').map(c=>c.text).join('\n')||'';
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
module.exports={references};
