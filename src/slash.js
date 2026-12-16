// Command names and availability follow the desktop composer. Unknown paths stay ordinary text.
export const commands=[
 ['plan','计划模式','先讨论并制定计划'],
 ['model','模型','选择模型和来源'],
 ['reasoning','思考强度','选择当前模型的思考档位'],
 ['goal','目标','输入要持续完成的目标','thread/goal/set'],
 ['persistent','Persistent 模式','选择支持长时间工作的模型'],
 ['compact','压缩上下文','为当前聊天腾出上下文','thread/compact/start'],
 ['review','代码审查','审查未提交的修改或指定内容','review/start'],
 ['fork','分支聊天','在当前工作区创建聊天分支','thread/fork'],
 ['new','新聊天','在同一工作区开始新聊天'],
 ['project','选择项目','在项目中开始新聊天'],
 ['chat','普通聊天','开始不关联项目的新聊天'],
 ['skills','技能','选择此工作区的技能','skills/list'],
 ['init','初始化项目','起草创建 AGENTS.md 的指令'],
 ['status','聊天状态','查看会话 ID、模型和上下文用量'],
 ['usage','用量','查看当前账户的用量限制','account/rateLimits/read'],
 ['mcp','MCP 服务','查看可用服务与工具数量','mcpServerStatus/list']
].map(([id,title,detail,method])=>({id,title,detail,method}));

export function parseSlash(text){
 const m=/^\/([\p{L}\p{N}_.-]*)(?:\s+([\s\S]*))?$/u.exec(text);
 if(!m)return null;
 const name=m[1].toLowerCase(),command=commands.find(c=>c.id===name);
 if(m[2]!=null&&!command)return null;
 return {name,command,args:m[2]?.trim()||'',hasSpace:m[2]!=null};
}

export function availableCommands({methods=[],active,threadId,mode,canPersist}){
 return commands.filter(c=>(!c.method||methods.includes(c.method))&&
   (c.id!=='persistent'||canPersist)&&(!['compact','fork'].includes(c.id)||threadId)&&
   (!active||!['review','compact','goal','init','plan','persistent'].includes(c.id)))
  .map(c=>c.id==='plan'&&mode==='plan'?{...c,detail:'关闭计划模式，恢复 Codex 模式'}:c);
}

export function filterCommands(options,query){
 const q=query.trim().toLowerCase();
 const rank=item=>item.id.toLowerCase()===q?0:item.id.toLowerCase().startsWith(q)?1:2;
 return options.filter(item=>!q||(item.id+' '+item.title+' '+(item.detail||'')).toLowerCase().includes(q))
  .sort((a,b)=>rank(a)-rank(b));
}

export function usageLines({rateLimits}){
 const lines=[];
 for(const slot of ['primary','secondary']){
  const data=rateLimits?.[slot];if(data?.usedPercent==null)continue;
  const m=data.windowDurationMins;
  const window=m?(m%1440===0?m/1440+' 天':m%60===0?m/60+' 小时':m+' 分钟'):'用量';
  lines.push(window+' · 已用 '+data.usedPercent+'%'+(data.resetsAt?' · '+new Date(data.resetsAt*1000).toLocaleString()+' 重置':''));
 }
 return lines.length?lines:['当前来源未提供额度信息'];
}
