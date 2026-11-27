import React,{useState} from 'react';
import {DataView,FileChanges} from './TranscriptItem.jsx';
import {CodeBlock} from './RichText.jsx';
export function formContent(schema,answers) {
 const result={};
 for(const [key,field] of Object.entries(schema.properties||{})) {
   const raw=answers[key]??field.default;
   if(raw===undefined||raw===''){if(schema.required?.includes(key))throw Error(`请填写 ${field.title||key}`);continue;}
   result[key]=field.type==='boolean'?raw===true||raw==='true':['number','integer'].includes(field.type)?Number(raw):['array','object'].includes(field.type)&&typeof raw==='string'?JSON.parse(raw):raw;
 }
 return result;
}
export default function Approval({request,onRespond}) {
 const [answers,setAnswers]=useState({}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const p=request.params||{},questions=p.questions,schema=p.requestedSchema,method=request.method;
 const desktop=p.mode==='openai/userVerification'||p.serverName==='codex_apps';
 const elicitation=method==='mcpServer/elicitation/request';
 const respond=async result=>{setBusy(true);setError('');try{await onRespond({requestId:request.id,threadId:p.threadId||request.threadId,result});}catch(e){setError(e.message);setBusy(false);}};
 const set=(key,value)=>setAnswers(prev=>({...prev,[key]:value}));
 const submit=event=>{event.preventDefault();try{void respond(questions?{answers:Object.fromEntries(questions.map(q=>[q.id,{answers:[String(answers[q.id]||'')]}]))}:{action:'accept',content:formContent(schema,answers)});}catch(e){setError(e.message);}};
 const decisions=(p.availableDecisions||['accept','acceptForSession','decline','cancel']).filter(x=>typeof x==='string'&&['accept','acceptForSession','decline','cancel'].includes(x));
 const url=typeof p.url==='string'&&/^https?:\/\//i.test(p.url)?p.url:null;
 return <section className="approval"><div className="approval-title"><span className="attention-dot"/>{questions?'需要你回答':method.includes('commandExecution')?'执行命令审批':method.includes('fileChange')?'文件修改审批':'需要你确认'}</div><p>{p.question||p.message||p.reason||'Codex 正在等待你的选择'}</p>{p.command&&<CodeBlock language="bash" text={p.command}/ >}{p.changes&&(Array.isArray(p.changes)?<FileChanges changes={p.changes}/>:<DataView value={p.changes}/>)}
  {desktop?<p>请到本机 Codex 完成此确认。桌面确认后，网页会自动继续。</p>:questions||schema?.properties?<form onSubmit={submit}>
   {questions?questions.map(q=><label key={q.id}><strong>{q.header||q.question}</strong><span>{q.question}</span>{q.options?.map(o=><label className="choice" key={o.label}><input type="radio" name={q.id} checked={answers[q.id]===o.label} onChange={()=>set(q.id,o.label)}/><span>{o.label}<small>{o.description}</small></span></label>)}<input type={q.isSecret?'password':'text'} placeholder="输入你的回答" required={!answers[q.id]} value={answers[q.id]||''} onChange={e=>set(q.id,e.target.value)}/></label>):Object.entries(schema.properties).map(([key,field])=>{
    const value=answers[key]??field.default??'',required=schema.required?.includes(key);
    return <label key={key}>{field.title||key}{field.description&&<small>{field.description}</small>}{field.type==='boolean'?<select value={String(value)} required={required} onChange={e=>set(key,e.target.value)}><option value="">请选择</option><option value="true">是</option><option value="false">否</option></select>:field.enum?<select value={value} required={required} onChange={e=>set(key,e.target.value)}><option value="">请选择</option>{field.enum.map((x,i)=><option key={x} value={x}>{field.enumNames?.[i]||x}</option>)}</select>:['array','object'].includes(field.type)?<textarea value={typeof value==='string'?value:JSON.stringify(value)} required={required} placeholder="JSON" onChange={e=>set(key,e.target.value)}/>:<input required={required} value={value} type={['number','integer'].includes(field.type)?'number':'text'} step={field.type==='integer'?1:'any'} min={field.minimum} max={field.maximum} minLength={field.minLength} maxLength={field.maxLength} pattern={field.pattern} onChange={e=>set(key,e.target.value)}/>}</label>;
   })}<div className="approval-actions"><button className="primary" disabled={busy}>提交回答</button></div></form>:method.includes('requestApproval')?<div className="approval-actions">{decisions.map(decision=><button key={decision} disabled={busy} className={decision==='accept'?'primary':''} onClick={()=>respond({decision})}>{{accept:'允许一次',acceptForSession:'本次会话允许',decline:'拒绝',cancel:'取消'}[decision]}</button>)}</div>:elicitation&&p.mode==='url'?<div><p>{url&&<a href={url} target="_blank" rel="noopener noreferrer">打开验证页面 ↗</a>}</p><button className="primary" disabled={busy} onClick={()=>respond({action:'accept'})}>已完成，继续</button></div>:<p>此确认需在本机 Codex 中处理。</p>}
  {elicitation&&p.mode!=='openai/userVerification'&&<div className="approval-actions"><button disabled={busy} onClick={()=>respond({action:'decline'})}>拒绝</button><button disabled={busy} onClick={()=>respond({action:'cancel'})}>取消</button></div>}{error&&<p className="error-text">{error}</p>}
 </section>;
}
