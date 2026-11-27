'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {once}=require('node:events');
const {createRelay,passwordRecord}=require('../relay/server.cjs');
const {createConnector}=require('../plugin/backend.cjs');
const {RemoteChat}=require('../../codex-forge/runtime/remote-chat.cjs');
const {createNativeConnection}=require('../../codex-forge/tests/fixtures/remote-chat-host.cjs');

(async()=>{
 const root=path.resolve(__dirname,'../output/modules-preview');fs.mkdirSync(root,{recursive:true});
 const image=path.join(root,'module-image.svg'),visual=path.join(root,'module-chart.html');
 fs.writeFileSync(image,'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260"><rect width="640" height="260" rx="18" fill="#213449"/><circle cx="110" cy="130" r="65" fill="#8cb4f2"/><path d="M210 130h90m-15-15 15 15-15 15" stroke="#c8d9eb" stroke-width="5" fill="none"/><rect x="340" y="65" width="230" height="130" rx="15" fill="#365d73"/><text x="455" y="140" text-anchor="middle" fill="#f2f5fa" font-family="sans-serif" font-size="25">Codex Web</text></svg>');
 fs.writeFileSync(visual,'<div class="card" id="counter-card"><strong>交互计数器</strong><p id="count">0</p><button id="increase">增加</button></div><script>document.getElementById("increase").onclick=()=>document.getElementById("count").textContent=Number(document.getElementById("count").textContent)+1;</script>');
 const threadId='render-fixture',turnId='render-turn';
 const items=[
  {id:'user',type:'userMessage',content:[{type:'text',text:'验证全部对话模块、白天黑夜模式和手机布局。'}]},
  {id:'reason',type:'reasoning',summary:['先检查消息类型，再验证实时状态与历史恢复。']},
  {id:'command',type:'commandExecution',command:'npm test -- --reporter=spec',cwd:'D:\\Code\\codex-forge-web',commandActions:[],status:'completed',durationMs:1420,exitCode:0,aggregatedOutput:'✓ 历史读取\n✓ 文件差异\n✓ 交互预览\n23 tests passed\n'+('long-output '.repeat(30))},
  {id:'files',type:'fileChange',status:'completed',changes:[{path:'src/very-long-directory-for-responsive-testing/components/message-renderer.jsx',kind:{type:'update'},diff:'--- a/src/renderer.jsx\n+++ b/src/renderer.jsx\n@@ -10,2 +10,3 @@\n const theme = "dark";\n-renderRaw(item);\n+renderCard(item);\n+renderPreview(item);'}]},
  {id:'plan',type:'plan',text:'## 实现计划\n\n- [x] 对话模块\n- [x] 白天和黑夜\n- [ ] 手机适配'},
  {id:'search',type:'webSearch',query:'Codex app server rendering',action:{type:'search',queries:['Codex app server','Mermaid diagrams']},results:[{type:'text_result',title:'Codex 文档',url:'https://developers.openai.com/codex/',snippet:'原生消息格式与客户端能力。'},{search_result_groups:[{entries:[{title:'Mermaid 图表',url:'https://mermaid.js.org/',snippet:'流程图和时序图。'}]}]}]},
  {id:'mcp',type:'mcpToolCall',tool:'查询记录',server:'local-fixture',arguments:{enabled:false,count:0},status:'completed',durationMs:320,result:{content:[{type:'text',text:'查询已完成，以下是 **结构化结果**。'}],structuredContent:{records:[{名称:'文件差异',启用:true,数量:3},{名称:'审批卡片',启用:false,数量:0}]}},mcpAppUi:{resourceUri:'ui://fixture/card',preferredModelDisplayMode:'inline'}},
  {id:'image',type:'imageView',path:image},
  {id:'agent',type:'collabAgentToolCall',tool:'spawnAgent',status:'completed',senderThreadId:threadId,receiverThreadIds:['child-fixture'],agentsStates:{'child-fixture':{status:'completed',message:'窄屏检查已完成。'}},model:'gpt-6.2-sol',prompt:'检查手机布局'},
  {id:'assistant',type:'agentMessage',text:'## 模块预览\n\n```javascript\nconst theme = "light";\nconsole.log(theme);\n```\n\n```mermaid\nflowchart LR\n A[网页] --> B[中转]\n B --> C[本机 Codex]\n```\n\n```html\n<div class="card"><strong>HTML 预览</strong><p id="value">0</p><button id="inc">增加数值</button></div><script>document.getElementById("inc").onclick=()=>document.getElementById("value").textContent=Number(document.getElementById("value").textContent)+1;</script>\n```\n\n::browser-complete{title="已验证网页模块"}\n\n::created-thread{threadId="child-fixture" title="手机布局检查"}\n\n\uE200visualize\uE202'+JSON.stringify({path:visual,title:'交互计数器'})+'\uE201'},
  {id:'questions',type:'agentMessage',text:'选择偏好：',questions:[{title:'选择展示方式',options:['完整卡片','紧凑显示']}]}
 ];
 const model={id:'fixture-model',model:'fixture-model',displayName:'本地渲染验证',isDefault:true,defaultReasoningEffort:'medium',supportedReasoningEfforts:[{reasoningEffort:'medium',description:'本地测试'}]};
 const thread={id:threadId,name:'模块、主题与手机适配验收',cwd:root,status:{type:'idle'}};
 const native=createNativeConnection({request:async(method,p)=>{
  if(method==='config/read')return {config:{model:'fixture-model',model_reasoning_effort:'medium'}};
  if(method==='model/list')return {data:[model],nextCursor:null};
  if(method==='project/list')return {data:[],nextCursor:null};
  if(method==='thread/list')return {data:[thread],nextCursor:null};
  if(['thread/read','thread/resume'].includes(method))return {thread:p.threadId==='child-fixture'?{...thread,id:p.threadId,name:'手机布局检查'}:thread,model:'fixture-model',reasoningEffort:'medium'};
  if(method==='thread/turns/list')return {data:[{id:turnId,status:'completed'}],nextCursor:null};
  if(method==='thread/items/read')return {data:items.filter(x=>p.itemIds.includes(x.id)).map(item=>({turnId,item,outputDeferred:false}))};
  if(method==='thread/items/list')return {data:[...items].reverse().map(item=>({turnId,outputDeferred:['commandExecution','mcpToolCall'].includes(item.type),item:['commandExecution','mcpToolCall'].includes(item.type)?{...item,aggregatedOutput:null,result:null}:item})),nextCursor:null};
  if(method==='turn/start'){setTimeout(()=>{native.notify('turn/plan/updated',{threadId,turnId,explanation:'实时计划更新',plan:[{step:'验证历史卡片',status:'completed'},{step:'验证实时模块',status:'inProgress'}]});native.notify('item/started',{threadId,turnId,item:{id:'live-command',type:'commandExecution',command:'检查实时输出',cwd:root,commandActions:[],status:'inProgress'}});native.notify('item/commandExecution/outputDelta',{threadId,turnId,itemId:'live-command',delta:'实时日志：连接正常\n'});},100);return {turn:{id:turnId,status:'inProgress'}};}
  if(method==='turn/interrupt'){native.notify('turn/completed',{threadId,turn:{id:turnId,status:'interrupted'}});return {};}
  throw Error('Unsupported fixture method '+method);
 }});
 const service=new RemoteChat({defaultCwd:()=>root});service.bind(native.connection);
 const origin='http://127.0.0.1:18877',token=crypto.randomBytes(32).toString('hex');
 const relay=createRelay({origin,deviceToken:token,...passwordRecord('local-render-only'),webRoot:path.resolve(__dirname,'../dist/web')});relay.server.listen(18877,'127.0.0.1');await once(relay.server,'listening');
 const connector=createConnector({request:(method,args,options)=>service.dispatch(method,args,options)},{allowLocal:true,connectionFile:path.join(root,'connection.json')});await connector.configure({url:origin,token});
 native.humanRequest({id:'fixture-approval',method:'item/tool/requestUserInput',params:{threadId,turnId,questions:[{id:'layout',header:'界面确认',question:'卡片在手机上是否清楚？',isOther:true,isSecret:false,options:[{label:'清楚',description:'继续验证'},{label:'需要调整',description:'记录反馈'}]}]}});
 console.log('Module preview: '+origin+' (isolated fixture; no model calls)');
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await connector.stop();service.dispose();await relay.close();process.exit(0);});
})().catch(error=>{console.error(error);process.exit(1);});
