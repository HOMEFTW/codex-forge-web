import React,{useEffect,useState} from 'react';
import {modelGroups,modelId,modelLabel,modelAlias} from './models.js';
import './models.css';

export default function ModelOptions({models,model,onChoose}){
 const groups=modelGroups(models),currentSource=modelAlias(model)?.id||'default';
 const [source,setSource]=useState(currentSource);
 useEffect(()=>setSource(currentSource),[model]);
 const available=models.some(entry=>modelId(entry)===model),group=groups.find(g=>g.id===source);
 const showSources=groups.some(g=>g.id!=='default')||!!modelAlias(model);
 return <>
  {showSources&&<label className="model-source-select">模型来源<select aria-label="模型来源" value={source} onChange={event=>setSource(event.target.value)}>{!group&&<option value={source}>当前来源不可用</option>}{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
  {!available&&model&&<p className="model-unavailable" role="status">当前模型：{modelLabel(model,models)}。目录中已不可用，请在本机检查来源或手动选择其他模型。</p>}
  {source!==currentSource&&<p className="model-source-hint">选择下面的模型以切换来源。</p>}
  <div className="menu-label">模型</div>
  {(group?.models||[]).map(entry=><button key={modelId(entry)} className={'model-option '+(modelId(entry)===model?'chosen':'')} aria-pressed={modelId(entry)===model} onClick={()=>onChoose(entry)}><span><strong>{modelLabel(modelId(entry),models,groups)}</strong><small>{entry.description}</small></span>{modelId(entry)===model&&<span aria-hidden="true">✓</span>}</button>)}
 </>;
}
