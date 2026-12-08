const {test}=require('node:test'),assert=require('node:assert/strict'),{buildSync}=require('esbuild'),vm=require('node:vm');
const moduleValue={exports:{}};vm.runInNewContext(buildSync({entryPoints:[require('node:path').resolve(__dirname,'../src/Approval.jsx')],bundle:true,platform:'node',format:'cjs',write:false,external:['react']}).outputFiles[0].text,{module:moduleValue,exports:moduleValue.exports,require});
const {formContent,default:Approval}=moduleValue.exports,React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const render=request=>renderToStaticMarkup(React.createElement(Approval,{request,onRespond(){throw Error('Rendering must not approve a request');}}));
test('MCP forms preserve boolean false and numeric answers, and special approvals stay on desktop',()=>{
 const values=formContent({properties:{ok:{type:'boolean'},count:{type:'integer'},optional:{type:'string'}},required:['ok','count']},{ok:'false',count:'3'});assert.equal(values.ok,false);assert.equal(values.count,3);assert.equal('optional'in values,false);
 assert.throws(()=>formContent({properties:{ok:{type:'boolean'}},required:['ok']},{}),/请填写/);
 const html=renderToStaticMarkup(React.createElement(Approval,{request:{id:'a',method:'mcpServer/elicitation/request',params:{serverName:'codex_apps',mode:'form',requestedSchema:{properties:{ok:{type:'boolean'}}}}}}));
 assert.match(html,/请到本机 Codex/);assert.doesNotMatch(html,/提交回答|允许一次/);assert.match(html,/拒绝/);
});

test('host-approved remote MCP cards expose confirmation while old desktop-only requests stay restricted',()=>{
 const request={id:'app',method:'mcpServer/elicitation/request',remoteApproval:{supported:true,reason:null},params:{threadId:'thread',serverName:'codex_apps',mode:'form',message:'允许本次 Computer Use 操作',requestedSchema:{type:'object',properties:{}}}};
 const html=render(request);assert.match(html,/允许一次/);assert.doesNotMatch(html,/请到本机/);
 const restricted=render({...request,remoteApproval:{supported:false,reason:'账户验证需要在桌面完成'}});
 assert.match(restricted,/账户验证需要在桌面完成/);assert.doesNotMatch(restricted,/允许一次|提交回答/);
});

test('permission requests show their real scope and offer only a turn-scoped grant or rejection',()=>{
 const html=render({id:'permission',method:'item/permissions/requestApproval',remoteApproval:{supported:true,reason:null},params:{threadId:'thread',permissions:{network:{enabled:true},fileSystem:{read:['D:\\Read'],write:['D:\\Write']}}}});
 assert.match(html,/权限申请/);assert.match(html,/访问网络/);assert.match(html,/D:\\Read/);assert.match(html,/D:\\Write/);
 assert.match(html,/仅本回合允许/);assert.match(html,/拒绝/);assert.doesNotMatch(html,/本次会话允许/);
});

test('missing native approval integration is visible until the host reports it ready',()=>{
 const notice=bootstrap=>renderToStaticMarkup(React.createElement(moduleValue.exports.ApprovalAvailability,{bootstrap}));
 assert.match(notice({approvalMethods:[]}),/网页审批暂不可用/);
 assert.match(notice({approvalStatus:{state:'unavailable',reason:'本机审批连接尚未准备好'}}),/本机审批连接尚未准备好/);
 assert.equal(notice({approvalStatus:{state:'ready',reason:null},approvalMethods:[]}), '');
 assert.equal(notice({approvalMethods:['item/tool/requestUserInput']}),'');
 assert.equal(notice(null),'');
});

test('managed command approvals offer only supported single-request decisions',()=>{
 const request={id:'command',method:'item/commandExecution/requestApproval',params:{threadId:'thread',command:'node --version',availableDecisions:['accept','acceptForSession','decline','cancel']}};
 const managed=render({...request,remoteApproval:{supported:true,reason:null}});
 assert.match(managed,/允许一次/);assert.match(managed,/拒绝/);assert.match(managed,/本次会话允许/);
 assert.match(render(request),/本次会话允许/);
 assert.doesNotMatch(render({...request,params:{...request.params,availableDecisions:['accept','decline']}}),/本次会话允许/);
 assert.doesNotMatch(render({...request,params:{threadId:'thread',command:'node --version'}}),/本次会话允许/);
});

test('Computer Use persistence buttons follow native declarations and keep the native reply shape',()=>{
 const request={id:'computer-use',method:'mcpServer/elicitation/request',remoteApproval:{supported:true,reason:null},params:{threadId:'thread',serverName:'node_repl',mode:'form',message:'Allow ChatGPT to use Files?',requestedSchema:{type:'object',properties:{}},_meta:{codex_approval_kind:'mcp_tool_call',connector_id:'computer-use',tool_name:'click',tool_params:{app:'Files'},persist:['session','always']}}};
 const html=render(request);
 assert.match(html,/允许本对话/);assert.match(html,/始终同意此应用/);assert.doesNotMatch(html,/本会话允许/);
 const sessionOnly=render({...request,params:{...request.params,_meta:{...request.params._meta,persist:'session'}}});
 assert.match(sessionOnly,/允许本对话/);assert.doesNotMatch(sessionOnly,/始终同意此应用/);
 const onceMeta={...request.params._meta};delete onceMeta.persist;
 const onceOnly=render({...request,params:{...request.params,_meta:onceMeta}});
 assert.match(onceOnly,/允许一次/);assert.doesNotMatch(onceOnly,/允许本对话|始终同意此应用/);
 const {mcpApprovalResult}=moduleValue.exports;
 assert.equal(JSON.stringify(mcpApprovalResult('accept',{},'always')),JSON.stringify({action:'accept',content:{},_meta:{persist:'always'}}));
 assert.equal(JSON.stringify(mcpApprovalResult('accept',{},'session')),JSON.stringify({action:'accept',content:{},_meta:{persist:'session'}}));
 assert.equal(JSON.stringify(mcpApprovalResult('accept',{})),JSON.stringify({action:'accept',content:{}}));
});
