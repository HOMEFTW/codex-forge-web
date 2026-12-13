import React,{useRef,useState} from 'react';
import {isApprovalUncertain} from './client.js';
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
export function elicitationPersistenceOptions(value) {
 const advertised=typeof value==='string'?[value]:Array.isArray(value)?value:[];
 return ['session','always'].filter(mode=>advertised.includes(mode));
}
export function elicitationResult(schema,answers,persist) {
 const result={action:'accept',content:formContent(schema,answers)};
 if(persist)result._meta={persist};
 return result;
}
export function ApprovalAvailability({bootstrap,syncError=''}) {
 const state=bootstrap?.approvalStatus?.state;
 const unavailable=bootstrap?.approvalStatus?state==='unavailable':bootstrap?.approvalMethods?.length===0;
 const degraded=state==='degraded'||(!unavailable&&!!syncError);
 if(unavailable)return <div className="offline-banner" role="status">网页审批暂不可用：{bootstrap.approvalStatus?.reason||'当前本机客户端未接通审批。需要确认时请先在本机处理，更新客户端后刷新网页。'}</div>;
 if(degraded)return <div className="offline-banner" role="status">审批状态待确认：{syncError||bootstrap?.approvalStatus?.reason||'审批快照读取失败'}。聊天与历史读取仍可正常使用，受影响的审批操作已停用，请在桌面端核对。</div>;
 return null;
}
function PermissionDetails({permissions={}}) {
 const fs=permissions.fileSystem;
 return <div className="permission-details">
  {permissions.network?.enabled!=null&&<p>访问网络：{permissions.network.enabled?'允许':'不允许'}</p>}
  {['read','write'].map(key=>fs?.[key]?.length>0&&<div key={key}><strong>{key==='read'?'读取文件':'修改文件'}</strong>{fs[key].map(path=><p key={path}><code>{path}</code></p>)}</div>)}
  {fs?.entries?.length>0&&<DataView value={fs.entries}/>}
  {fs?.globScanMaxDepth!=null&&<p>目录扫描深度：{fs.globScanMaxDepth}</p>}
  <p>仅对本回合生效。</p>
 </div>;
}
export function ApprovalOutcome({state}) {
 if(state==='accepted')return <p role="status">提交已接收（宿主连接已受理）。最终结果以桌面端为准。</p>;
 if(state==='uncertain')return <p className="error-text" role="alert">最终结果待确认，已停用重复提交。请核对桌面端状态。</p>;
 return null;
}
export default function Approval({request,onRespond,disabled=false,outcome=null}) {
 const [answers,setAnswers]=useState({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[localOutcome,setLocalOutcome]=useState(null);
 const sending=useRef(false);
 const activeOutcome=localOutcome||outcome;
 const locked=busy||disabled||!!activeOutcome;
 const p=request.params||{},questions=p.questions,schema=p.requestedSchema,method=request.method;
 const desktop=request.remoteApproval?.supported===false||p.mode==='openai/userVerification'||(p.serverName==='codex_apps'&&request.remoteApproval?.supported!==true);
 const elicitation=method==='mcpServer/elicitation/request';
 const permissions=method==='item/permissions/requestApproval';
 const respond=async result=>{
  if(locked||sending.current)return;
  sending.current=true;
  setBusy(true);setError('');
  try{
   const res=await onRespond({requestId:request.id,threadId:p.threadId||request.threadId,result,userConfirmed:true});
   if(res?.accepted)setLocalOutcome({state:'accepted'});
  }catch(e){
   if(isApprovalUncertain(e))setLocalOutcome({state:'uncertain'});
   else setError(e.message);
  }finally{
   sending.current=false;
   setBusy(false);
  }
 };
 const set=(key,value)=>setAnswers(prev=>({...prev,[key]:value}));
 const submit=event=>{event.preventDefault();try{void respond(questions?{answers:Object.fromEntries(questions.map(q=>[q.id,{answers:[String(answers[q.id]||'')]}]))}:elicitationResult(schema,answers));}catch(e){setError(e.message);}};
 const singleDecisions=['accept','decline','cancel'];
 const decisions=(Array.isArray(p.availableDecisions)?p.availableDecisions:singleDecisions).filter(x=>singleDecisions.includes(x)||x==='acceptForSession'&&request.remoteApproval?.acceptForSession===true);
 const persistModes=elicitation&&p.mode==='form'&&schema?.properties?elicitationPersistenceOptions(request.remoteApproval?.persist):[];
 const acceptPersistently=persist=>{try{void respond(elicitationResult(schema,answers,persist));}catch(e){setError(e.message);}};
 const url=typeof p.url==='string'&&/^https?:\/\//i.test(p.url)?p.url:null;
 return <section className="approval"><div className="approval-title"><span className="attention-dot"/>{permissions?'权限申请':questions?'需要你回答':method.includes('commandExecution')?'执行命令审批':method.includes('fileChange')?'文件修改审批':'需要你确认'}</div><p>{p.question||p.message||p.reason||'Codex 正在等待你的选择'}</p>{p.command&&<CodeBlock language="bash" text={p.command}/ >}{p.changes&&(Array.isArray(p.changes)?<FileChanges changes={p.changes}/>:<DataView value={p.changes}/>)}{permissions&&<PermissionDetails permissions={p.permissions}/>}
  {desktop?<p>{request.remoteApproval?.reason||'请到本机 Codex 完成此确认。桌面确认后，网页会自动继续。'}</p>:permissions?<div className="approval-actions"><button className="primary" disabled={locked} onClick={()=>respond({permissions:p.permissions,scope:'turn'})}>仅本回合允许</button><button disabled={locked} onClick={()=>respond({permissions:{},scope:'turn'})}>拒绝</button></div>:questions||schema?.properties?<form onSubmit={submit}>
   {questions?questions.map(q=><label key={q.id}><strong>{q.header||q.question}</strong><span>{q.question}</span>{q.options?.map(o=><label className="choice" key={o.label}><input type="radio" name={q.id} checked={answers[q.id]===o.label} onChange={()=>set(q.id,o.label)}/><span>{o.label}<small>{o.description}</small></span></label>)}<input type={q.isSecret?'password':'text'} placeholder="输入你的回答" required={!answers[q.id]} value={answers[q.id]||''} onChange={e=>set(q.id,e.target.value)}/></label>):Object.entries(schema.properties).map(([key,field])=>{
    const value=answers[key]??field.default??'',required=schema.required?.includes(key);
    return <label key={key}>{field.title||key}{field.description&&<small>{field.description}</small>}{field.type==='boolean'?<select value={String(value)} required={required} onChange={e=>set(key,e.target.value)}><option value="">请选择</option><option value="true">是</option><option value="false">否</option></select>:field.enum?<select value={value} required={required} onChange={e=>set(key,e.target.value)}><option value="">请选择</option>{field.enum.map((x,i)=><option key={x} value={x}>{field.enumNames?.[i]||x}</option>)}</select>:['array','object'].includes(field.type)?<textarea value={typeof value==='string'?value:JSON.stringify(value)} required={required} placeholder="JSON" onChange={e=>set(key,e.target.value)}/>:<input required={required} value={value} type={['number','integer'].includes(field.type)?'number':'text'} step={field.type==='integer'?1:'any'} min={field.minimum} max={field.maximum} minLength={field.minLength} maxLength={field.maxLength} pattern={field.pattern} onChange={e=>set(key,e.target.value)}/>}</label>;
   })}<div className="approval-actions"><button className="primary" disabled={locked}>{questions||Object.keys(schema.properties).length?'提交回答':'允许一次'}</button>{persistModes.map(persist=><button key={persist} type="button" disabled={locked} onClick={()=>acceptPersistently(persist)}>{persist==='always'?'始终允许':'本次会话允许'}</button>)}</div></form>:method.includes('requestApproval')?<div className="approval-actions">{decisions.map(decision=><button key={decision} disabled={locked} className={decision==='accept'?'primary':''} onClick={()=>respond({decision})}>{{accept:'允许一次',acceptForSession:'本次会话允许',decline:'拒绝',cancel:'取消'}[decision]}</button>)}</div>:elicitation&&p.mode==='url'?<div><p>{url&&<a href={url} target="_blank" rel="noopener noreferrer">打开验证页面 ↗</a>}</p><button className="primary" disabled={locked} onClick={()=>respond({action:'accept'})}>已完成，继续</button></div>:<p>此确认需在本机 Codex 中处理。</p>}
  {elicitation&&p.mode!=='openai/userVerification'&&request.remoteApproval?.supported!==false&&<div className="approval-actions"><button disabled={locked} onClick={()=>respond({action:'decline'})}>拒绝</button><button disabled={locked} onClick={()=>respond({action:'cancel'})}>取消</button></div>}
  <ApprovalOutcome state={activeOutcome?.state}/>
  {disabled&&!activeOutcome&&<p className="error-text" role="status">当前审批操作已停用，请在桌面端核对。</p>}
  {error&&<p className="error-text">{error}</p>}
 </section>;
}
