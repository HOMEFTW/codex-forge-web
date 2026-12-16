import React,{useEffect,useRef,useState} from 'react';
import {availableCommands,filterCommands,parseSlash,usageLines} from './slash.js';
import {modelId,modelLabel} from './models.js';
import {projectPath} from './Projects.jsx';
import './slash.css';

export function useSlashMenu({draft,setDraft,methods=[],threadId,cwd,models,efforts,mode,active,projects,call,run,
 online,composing,inputRef,busy,setError,info,setInfo,effortLabels}){
 const [focused,setFocused]=useState(false),[dismissed,setDismissed]=useState(false);
 const [index,setIndex]=useState(0),[skills,setSkills]=useState(null);
 const list=useRef(null);
 const parsed=parseSlash(draft);
 const visible=focused&&online&&!busy&&!composing&&!dismissed&&!!parsed;
 const query=parsed?.name||'',sub=parsed?.hasSpace&&parsed?.command?.id;
 const loadSkills=visible&&methods.includes('skills/list')&&(!sub||sub==='skills');
 useEffect(()=>{
  if(!loadSkills)return;
  let current=true;
  setSkills(null);
  call('skills/list',{cwds:cwd?[cwd]:[]}).then(result=>{
   if(current)setSkills({cwd,items:result.data.flatMap(d=>d.skills).map(skill=>({
    id:skill.name,title:skill.name,detail:skill.description,skill
   }))});
  },error=>{if(current)setSkills({cwd,items:[],error:error.message});});
  return ()=>{current=false;};
 },[loadSkills,cwd,call,threadId]);
 const skillRows=skills?.cwd===cwd?skills.items:[];
 const availableModels=models.filter(m=>!m.hidden);
 const persistent=availableModels.filter(m=>m.supportedReasoningEfforts?.some(e=>e.reasoningEffort==='persistent'));
 const options=availableCommands({methods,threadId,active,mode,canPersist:persistent.length>0});
 const enabled=options.find(c=>c.id===query);
 const submenus={
  model:()=>availableModels.map(m=>({id:modelId(m),title:modelLabel(modelId(m),models),model:m})),
  persistent:()=>persistent.map(m=>({id:modelId(m),title:modelLabel(modelId(m),models),model:m})),
  reasoning:()=>efforts.map(({reasoningEffort:id,description})=>({id,title:effortLabels[id]||id,detail:description})),
  project:()=>projects.map(p=>({id:p.id,title:p.name||projectPath(p),detail:projectPath(p),project:p})),
  skills:()=>skillRows,
  review:()=>[{id:'uncommittedChanges',title:'审查未提交的修改',detail:'包括暂存、未暂存和未跟踪文件'}]
 };
 const submenu=enabled&&sub&&submenus[sub];
 const rows=visible?submenu?filterCommands(submenu(),parsed.args):
  !sub?filterCommands([...options,...skillRows.filter(s=>!options.some(c=>c.id===s.id))],query):[]:[];
 const selected=Math.min(index,Math.max(0,rows.length-1));
 const hint=sub==='goal'&&enabled&&!parsed.args;
 const open=visible&&(rows.length>0||!!submenu||hint);
 useEffect(()=>{setIndex(0);setDismissed(false);},[draft,threadId]);
 useEffect(()=>{list.current?.children[selected]?.scrollIntoView({block:'nearest'});},[selected,open]);
 const choose=(item,args='')=>{
  if(!item||busy||!online)return;
  inputRef.current?.focus();setError('');setInfo(null);
  if(item.skill)return run('skill',item.skill);
  if(submenu)return run(sub,item);
  if(submenus[item.id]||item.id==='goal'&&!args){
   setDraft('/'+item.id+' ');return;
  }
  run(item.id,args);
 };
 const submit=()=>{
  if(!parsed||dismissed)return false;
  if(!online||busy)return true;
  if(parsed.command&&!enabled){setError('当前聊天或客户端暂不支持这条命令');return true;}
  if(!parsed.hasSpace&&open&&rows.length){choose(rows[selected]);return true;}
  if(!parsed.command)return false;
  if(submenu){
   if(sub==='review'&&parsed.args)run('review',{instructions:parsed.args});
   else if(rows.length)choose(rows[selected]);
   else setError('请选择列表中的可用项');
   return true;
  }
  if(parsed.args&&!['goal','plan'].includes(query)){setError('这条命令无需附加文字');return true;}
  choose(enabled,parsed.args);return true;
 };
 const onKeyDown=e=>{
  if(e.key==='Escape'&&(open||info)){e.preventDefault();setDismissed(true);setInfo(null);return true;}
  if(!open||e.shiftKey||e.ctrlKey||e.altKey||e.metaKey)return false;
  if(['ArrowUp','ArrowDown'].includes(e.key)&&rows.length){
   e.preventDefault();setIndex((selected+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length);return true;
  }
  if(e.key==='Tab'&&rows.length){e.preventDefault();choose(rows[selected]);return true;}
  return false;
 };
 const panel=open?<div className="slash-panel" data-popover>
  <header>{submenu||hint?enabled.title:'命令与技能'}<small>↑ ↓ 选择 · Enter 确认 · Esc 关闭</small></header>
  <div role="listbox" id="composer-commands" aria-label="斜杠命令" ref={list}>
   {rows.map((item,i)=><button type="button" role="option" id={'slash-'+i} aria-selected={selected===i}
    key={item.skill?.path||item.id} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(item)}>
    {!submenu&&<code>{item.skill?'$':'/'}{item.id}</code>}
    <span><strong>{item.title}</strong>{item.detail&&<small>{item.detail}</small>}</span>
   </button>)}
   {!rows.length&&<div className="slash-empty">{hint?'在 /goal 后输入要持续完成的目标，按 Enter 开始':sub==='skills'&&(!skills||skills.error)?skills?.error||'正在读取技能…':sub==='review'&&parsed.args?'按 Enter 审查指定内容':'没有匹配项'}</div>}
  </div>
 </div>:info?<div className="slash-panel slash-info" role="status"><header>{info.title}<button type="button" aria-label="关闭命令结果" onClick={()=>setInfo(null)}>×</button></header>
  {info.lines.map((line,i)=><div key={i}>{line}</div>)}</div>:null;
 return {panel,submit,onKeyDown,props:{'aria-controls':open?'composer-commands':undefined,'aria-activedescendant':open&&rows.length?'slash-'+selected:undefined,
  onFocus:()=>setFocused(true),onBlur:()=>setFocused(false)}};
}

export async function commandInfo(id,{call,threadId,model,usage,methods}){
 const thread=threadId?{threadId}:{};
 if(id==='mcp'){
  let cursor=null;const lines=[];
  do{
   const page=await call('mcpServerStatus/list',{...thread,detail:'toolsAndAuthOnly',cursor,limit:50});
   for(const server of page.data)lines.push(server.name+' · '+server.toolCount+' 个工具 · '+server.authStatus);
   cursor=page.nextCursor;
  }while(cursor);
  return {title:'MCP 服务',lines:lines.length?lines:['当前没有 MCP 服务']};
 }
 const lines=id==='status'?['会话 '+(threadId||'新聊天'),model,'上下文 '+(usage?.last?.totalTokens??usage?.total?.totalTokens??0)+(usage?.modelContextWindow?' / '+usage.modelContextWindow:'')]:[];
 if(methods.includes('account/rateLimits/read')){
  try{lines.push(...usageLines(await call('account/rateLimits/read',{...thread,excludeResetCreditDetails:true})));}
  catch(error){lines.push('未能读取额度 · '+error.message);}
 }
 return {title:id==='status'?'聊天状态':'用量',lines};
}
