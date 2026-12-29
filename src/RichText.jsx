import {createPortal} from 'react-dom';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {fileCitations,fileName,uploadLinks} from '../shared/file-references.cjs';
import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js/lib/common';
import InteractivePreview from './InteractivePreview.jsx';
import {diffLines,imageUrl,localReference,messageBlocks,safeUrl} from './render-data.js';

const md=new MarkdownIt({html:false,linkify:true,breaks:true});
// Inline parsing keeps code spans, fenced examples and surrounding Markdown intact.
md.inline.ruler.before('text','file-citation',(state,silent)=>{
 if(state.src[state.pos]!==':'||!/^::?codex-file-citation\{/.test(state.src.slice(state.pos,state.pos+23)))return false;
 const match=fileCitations(state.src.slice(state.pos))[0];
 if(!match||match.index!==0)return false;
 if(!silent)state.push('file_citation','',0).meta=match;
 state.pos+=match.raw.length;
 return true;
});
md.renderer.rules.file_citation=(tokens,i,options,env)=>{
 const ref=tokens[i].meta.reference,index=env.citations.push(ref)-1;
 return '<button type="button" class="chat-file" data-citation="'+index+'" title="下载引用文件">'+md.utils.escapeHtml(fileName(ref))+'</button>';
};

export function UserText({text,onFile,pending}) {
 const [error,setError]=useState('');
 const parts=[];let at=0;
 for(const {index,raw,reference,label} of uploadLinks(text)){
  parts.push(text.slice(at,index),<button key={index} type="button" className="chat-file" disabled={pending||!onFile} title="下载附件" onClick={async()=>{
   setError('');try{await onFile(reference);}catch(e){setError(e.message);}
  }}>{label||fileName(reference)}</button>);
  at=index+raw.length;
 }
 return <>{parts}{text.slice(at)}{error&&<span role="alert" className="error-text">{error}</span>}</>;
}

md.core.ruler.after('inline','task-checkboxes',state=>{
 for(let i=2;i<state.tokens.length;i++){
  const token=state.tokens[i],first=token.children?.[0];
  if(token.type!=='inline'||state.tokens[i-2]?.type!=='list_item_open'||first?.type!=='text')continue;
  const match=/^\[([ xX])\]\s+/.exec(first.content);if(!match)continue;
  first.content=first.content.slice(match[0].length);const check=new state.Token('task_checkbox','input',0);check.meta={checked:match[1]!==' '};token.children.unshift(check);
 }
});
md.renderer.rules.task_checkbox=(tokens,index)=>`<input class="task-checkbox" type="checkbox" disabled aria-label="${tokens[index].meta.checked?'已完成':'未完成'}"${tokens[index].meta.checked?' checked':''}> `;
const link=md.renderer.rules.link_open||((tokens,index,options,env,self)=>self.renderToken(tokens,index,options));
md.renderer.rules.link_open=(tokens,index,options,env,self)=>{tokens[index].attrSet('target','_blank');tokens[index].attrSet('rel','noopener noreferrer');return link(tokens,index,options,env,self);};
md.renderer.rules.image=(tokens,index,options,env)=>{
 const token=tokens[index],source=token.attrGet('src');
 if(!localReference(source)&&!imageUrl(source))return '<span>'+md.utils.escapeHtml(token.content||'图片不可用')+'</span>';
 const slot=env.images.push({source,label:token.content||'图片'})-1;
 return '<span data-inline-media="'+slot+'"></span>';
};

export function CopyButton({text,label='复制',className='copy-control',failureLabel='复制失败，请手动选择文字'}) {
 const [copied,setCopied]=useState(false),[error,setError]=useState(''),timer=useRef();
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 return <button className={className} title={error||label} aria-label={label} onClick={async()=>{
  clearTimeout(timer.current);
  try{await navigator.clipboard.writeText(text||'');setError('');setCopied(true);timer.current=setTimeout(()=>setCopied(false),1500);}
  catch{setCopied(false);setError(failureLabel);}
 }}>{error||(copied?'已复制':label)}</button>;
}

export function Diff({text,kind}) {
 const lines=useMemo(()=>diffLines(text,kind),[text,kind]);
 return <div className="diff-scroll" tabIndex={0} aria-label="文件差异"><table className="diff-lines"><tbody>{lines.map((line,i)=><tr key={i} className={'diff-'+line.kind}><td className="line-number" aria-hidden="true">{line.old}</td><td className="line-number" aria-hidden="true">{line.next}</td><td><code>{line.text||' '}</code></td></tr>)}</tbody></table></div>;
}

export function CodeBlock({language='',text='',complete=true}) {
 const interactive=complete&&['html','mermaid'].includes(language),[tab,setTab]=useState(language==='mermaid'?'preview':'code');
 const highlighted=useMemo(()=>{try{return language&&hljs.getLanguage(language)?hljs.highlight(text,{language,ignoreIllegals:true}).value:md.utils.escapeHtml(text);}catch{return md.utils.escapeHtml(text);}},[text,language]);
 return <section className="rich-code"><header className="module-toolbar"><span>{language||'代码'}</span><div>{interactive&&<><button aria-pressed={tab==='preview'} onClick={()=>setTab('preview')}>预览</button><button aria-pressed={tab==='code'} onClick={()=>setTab('code')}>代码</button></>}<CopyButton text={text} label="复制代码"/></div></header>{interactive&&tab==='preview'?<InteractivePreview {...(language==='mermaid'?{diagram:text}:{html:text})} title={language==='mermaid'?'Mermaid 图表':'HTML 预览'}/>:language==='diff'?<Diff text={text}/>:<pre tabIndex={0}><code className="hljs" dangerouslySetInnerHTML={{__html:highlighted}}/></pre>}</section>;
}

export function Media({source,onFile,label='图片',kind='image',auto=true}) {
 const ref=useRef(),[file,setFile]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[stage,setStage]=useState('thumb');
 const load=async()=>{setBusy(true);setError('');try{setFile(await onFile(source,true));}catch(e){setError(e.message);}finally{setBusy(false);}};
 useEffect(()=>()=>{if(file?.url)URL.revokeObjectURL(file.url);},[file]);
 useEffect(()=>{
  if(!auto||!(localReference(source)||/^forge-tool-image:\d+$/.test(source))||!onFile||file||error||busy)return;
  const observer=new IntersectionObserver(entries=>{if(entries.some(x=>x.isIntersecting)){observer.disconnect();void load();}},{rootMargin:'100px'});observer.observe(ref.current);return()=>observer.disconnect();
 },[source,onFile,auto,file,error,busy]);
 const url=file?.url||(kind==='image'?imageUrl(source):safeUrl(source)||(/^data:audio\/[\w.+-]+;base64,/.test(source||'')?source:null));
 const thumb=kind==='image'&&url&&!error&&stage==='thumb';
 const viewer=stage==='viewer';
 const dialog=useRef();
 useEffect(()=>{if(viewer)dialog.current?.showModal();},[viewer]);
 return <figure ref={ref} className={'media-card'+(thumb?' media-thumb':kind==='image'?' media-preview':'')}>
  {url?kind==='audio'?<audio controls preload="none" src={url}/>:<button className="image-button" title={label} aria-label={thumb?'放大图片':'进入看图模式'} onClick={()=>setStage(thumb?'preview':'viewer')}><img src={url} alt={label} loading="lazy" onError={()=>setError('图片未能加载，请下载后查看。')}/></button>:<button disabled={busy||!onFile} onClick={load}>{busy?'正在读取…':label.startsWith('查看')?label:`查看${label}`}</button>}
  <figcaption>{label}{stage!=='thumb'&&<button onClick={()=>setStage('thumb')}>收起图片</button>}{file&&<a href={file.url} download={file.name}>下载</a>}</figcaption>
  {error&&<p className="error-text">{error} {(localReference(source)||/^forge-tool-image:\d+$/.test(source))&&<button onClick={load}>重试</button>}</p>}
  {viewer&&<dialog ref={dialog} className="media-expanded" aria-label={label} onClose={()=>setStage('preview')}>
   <button className="image-button" aria-label="退出看图模式" onClick={()=>dialog.current.close()}><img src={url} alt={label}/></button>
   <div className="viewer-actions">{label}<button onClick={()=>dialog.current.close()}>关闭</button>{file&&<a href={file.url} download={file.name}>下载</a>}</div>
  </dialog>}
 </figure>;
}

function VisualFile({path,title='交互图表',onFile}) {
 const [html,setHtml]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 return <section className="visual-file">{html==null?<div className="module-card"><strong>{title}</strong><p className="module-muted">{path.split(/[\\/]/).pop()}</p><button disabled={busy||!onFile} onClick={async()=>{setBusy(true);try{const file=await onFile(path,true);try{setHtml(await file.text());}finally{URL.revokeObjectURL(file.url);}}catch(e){setError(e.message);}finally{setBusy(false);}}}>{busy?'正在读取…':'打开交互预览'}</button>{error&&<p className="error-text">{error}</p>}</div>:<InteractivePreview html={html} title={title}/>}</section>;
}

function Directive({name,attributes:a,raw,onFile,onOpenThread}) {
 if(name==='browser-complete')return <div className="module-notice"><span>✓</span>{a.title||'浏览器操作已完成'}</div>;
 if(['codex-inline-vis','codex-live-vis'].includes(name)&&a.path)return <VisualFile path={a.path} title={a.title} onFile={onFile}/>;
 if(name==='created-thread')return <div className="module-card thread-card"><span>新聊天</span><strong>{a.title||'已创建聊天'}</strong>{a.threadId&&onOpenThread?<button onClick={()=>onOpenThread(a.threadId)}>打开聊天 ↗</button>:<small>聊天正在准备中</small>}</div>;
 if(name==='code-comment')return <section className="module-card review-comment"><strong>{a.title||'代码审查'}</strong><Markdown text={a.body||''} onFile={onFile}/>{a.file&&<button className="file-reference" onClick={()=>onFile?.(a.file+(a.start?':'+a.start:''))}>{a.file}{a.start?':'+a.start:''}</button>}</section>;
 if(name==='inbox-item')return <div className="module-card"><strong>{a.title||'任务更新'}</strong><p>{a.summary||''}</p></div>;
 return <details className="module-card"><summary>客户端模块 · {name}</summary><pre>{raw}</pre><small>此模块的完整操作可在本机 Codex 中使用。</small></details>;
}

function Markdown({text,onFile,sources=[]}) {
 const [error,setError]=useState('');
 // Citation identifiers are labels only unless the host supplied an actual source URL.
 const content=text.replace(/\uE200cite\uE202([^\uE201]+)\uE201/g,(_,ids)=>ids.split('\uE202').map(id=>{const source=sources.find(s=>s.ref===id);return source?`[${source.title.replace(/[\[\]]/g,'')}](${encodeURI(source.url)})`:`〔来源 ${id}〕`;}).join(' '));
 const {markup,citations,images}=useMemo(()=>{
  const citations=[],images=[];
  return {markup:{__html:md.render(content,{citations,images})},citations,images};
 },[content]);
 const [slots,setSlots]=useState([]);
 const mount=useMemo(()=>node=>{
  if(node)setSlots(images.length?Array.from(node.querySelectorAll('[data-inline-media]')):[]);
 },[images]);
 return <><div ref={mount} className="markdown" onClick={async e=>{const target=e.target.closest('[data-citation],[data-reference],a');if(!target||!onFile)return;if(target.dataset.citation!=null){setError('');try{await onFile(citations[Number(target.dataset.citation)]);}catch(err){setError(err.message);}return;}const ref=target.dataset.reference||target.getAttribute('href');if(!localReference(ref))return;e.preventDefault();const refs=[...text.matchAll(/\]\((?:<([^>]+)>|([^\s)]+))(?:\s+"[^"]*")?\)/g)].map(m=>m[1]||m[2]);const original=refs.find(x=>{try{return decodeURIComponent(x)===decodeURIComponent(ref);}catch{return x===ref;}})||ref;try{await onFile(original);}catch(error){setError(error.message);}}} dangerouslySetInnerHTML={markup}/>
 {images.map((image,i)=>slots[i]&&createPortal(<Media {...image} onFile={onFile}/>,slots[i],String(i)))}
 {error&&<p className="error-text">{error}</p>}</>;
}

export default function RichText({text='',onFile,onOpenThread,sources}) {
 const blocks=useMemo(()=>messageBlocks(text),[text]);
 return <div className="rich-text">{blocks.map((block,i)=>{
  if(block.type==='code')return <CodeBlock key={i} {...block}/>;
  if(block.type==='media')return <Media key={i} {...block} onFile={onFile}/>;
  if(block.type==='visualization')return <VisualFile key={i} {...block} onFile={onFile}/>;
  if(block.type==='directive')return <Directive key={i} {...block} onFile={onFile} onOpenThread={onOpenThread}/>;
  if(block.type==='plan')return <section className="module-card proposed-plan" key={i}><div className="module-heading">执行计划</div><Markdown text={block.text} onFile={onFile}/></section>;
  if(!block.text.trim())return null;
  return <Markdown key={i} text={block.text} onFile={onFile} sources={sources}/>;
 })}</div>;
}
