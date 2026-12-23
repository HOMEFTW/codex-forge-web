const {test}=require('node:test'),assert=require('node:assert/strict'),{buildSync}=require('esbuild'),vm=require('node:vm');
const moduleValue={exports:{}};vm.runInNewContext(buildSync({entryPoints:[require('node:path').resolve(__dirname,'../src/Approval.jsx')],bundle:true,platform:'node',format:'cjs',write:false,external:['react','react-dom']}).outputFiles[0].text,{module:moduleValue,exports:moduleValue.exports,require});
const {formContent,elicitationPersistenceOptions,elicitationResult,default:Approval}=moduleValue.exports,React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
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

test('MCP persistence buttons mirror advertised scope and send native persist metadata',()=>{
 assert.deepEqual(Array.from(elicitationPersistenceOptions('always')),['always']);
 assert.deepEqual(Array.from(elicitationPersistenceOptions(['session','always','future'])),['session','always']);
 const schema={type:'object',properties:{approved:{type:'boolean'}},required:['approved']};
 assert.deepEqual(JSON.parse(JSON.stringify(elicitationResult(schema,{approved:'true'},'always'))),{action:'accept',content:{approved:true},_meta:{persist:'always'}});
 assert.deepEqual(JSON.parse(JSON.stringify(elicitationResult(schema,{approved:'false'},'session'))),{action:'accept',content:{approved:false},_meta:{persist:'session'}});
 const base={id:'app',method:'mcpServer/elicitation/request',remoteApproval:{supported:true,reason:null},params:{threadId:'thread',serverName:'fixture',mode:'form',_meta:{persist:['session','always']},requestedSchema:{type:'object',properties:{approved:{type:'boolean'}}}}};
 const legacy=render(base);assert.match(legacy,/提交回答/);assert.doesNotMatch(legacy,/始终允许|本次会话允许/);
 const html=render({...base,remoteApproval:{...base.remoteApproval,persist:['session','always']}});assert.match(html,/提交回答/);assert.match(html,/本次会话允许/);assert.match(html,/始终允许/);
 const sessionOnly=render({...base,remoteApproval:{...base.remoteApproval,persist:['session']},params:{...base.params,_meta:{persist:'session'}}});assert.match(sessionOnly,/本次会话允许/);assert.doesNotMatch(sessionOnly,/始终允许/);
 const noPersistence=render({...base,params:{...base.params,_meta:{}}});assert.doesNotMatch(noPersistence,/始终允许|本次会话允许/);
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

test('command and file approvals require host support for session decisions',()=>{
 const request={id:'command',method:'item/commandExecution/requestApproval',params:{threadId:'thread',command:'node --version',availableDecisions:['accept','acceptForSession','decline','cancel']}};
 for(const method of ['item/commandExecution/requestApproval','item/fileChange/requestApproval']){
  const legacy=render({...request,method,remoteApproval:{supported:true,reason:null}});
  assert.match(legacy,/允许一次/);assert.match(legacy,/拒绝/);assert.doesNotMatch(legacy,/始终允许|本次会话允许/);
  const remoteApproval={supported:true,reason:null,acceptForSession:true};
  const managed=render({...request,method,remoteApproval});
  assert.match(managed,/允许一次/);assert.match(managed,/本次会话允许/);assert.doesNotMatch(managed,/始终允许/);
  assert.doesNotMatch(render({...request,method,remoteApproval,params:{threadId:'thread',availableDecisions:['accept','decline']}}),/始终允许|本次会话允许/);
 }
 assert.doesNotMatch(render(request),/始终允许|本次会话允许/);
});

test('ApprovalAvailability distinguishes degraded snapshot from unavailable channel without hiding chat', () => {
 const notice = (bootstrap, syncError) => renderToStaticMarkup(React.createElement(moduleValue.exports.ApprovalAvailability, {bootstrap, syncError}));
 const degraded = notice({approvalStatus: {state: 'degraded', reason: '快照读取超时'}});
 assert.match(degraded, /审批状态待确认/);
 assert.match(degraded, /快照读取超时/);
 assert.match(degraded, /聊天与历史读取仍可正常使用/);
 const syncErr = notice({approvalStatus: {state: 'ready', reason: null}}, '网络抖动');
 assert.match(syncErr, /审批状态待确认/);
 assert.match(syncErr, /网络抖动/);
});

test('Approval card disables duplicate submission on degraded, accepted, and uncertain outcomes', () => {
 const request = {id: 'cmd-1', method: 'item/commandExecution/requestApproval', remoteApproval: {supported: true, reason: null}, params: {threadId: 't1', command: 'echo hi', availableDecisions: ['accept', 'decline']}};
 const degradedHtml = renderToStaticMarkup(React.createElement(Approval, {request, disabled: true, onRespond() {}}));
 assert.match(degradedHtml, /disabled=""/);
 assert.match(degradedHtml, /当前审批操作已停用/);
 const acceptedHtml = renderToStaticMarkup(React.createElement(Approval, {request, outcome: {state: 'accepted'}, onRespond() {}}));
 assert.match(acceptedHtml, /disabled=""/);
 assert.match(acceptedHtml, /已提交，正在同步审批状态/);
 assert.doesNotMatch(acceptedHtml, /最终结果以桌面端为准/);
 const uncertainHtml = renderToStaticMarkup(React.createElement(Approval, {request, outcome: {state: 'uncertain'}, onRespond() {}}));
 assert.match(uncertainHtml, /disabled=""/);
 assert.match(uncertainHtml, /最终结果待确认/);
 assert.match(uncertainHtml, /核对桌面端状态/);
});

test('ChatClient marks disconnect rejections as CONNECTION_LOST with uncertain: true', async () => {
 const clientMod = {exports: {}};
 const clientCode = buildSync({entryPoints: [require('node:path').resolve(__dirname, '../src/client.js')], bundle: true, platform: 'node', format: 'cjs', write: false}).outputFiles[0].text;
 let socket;
 class FakeWS {
  static OPEN = 1;
  constructor() { this.readyState = 1; socket = this; }
  send() {}
  close() {}
 }
 vm.runInNewContext(clientCode, {module: clientMod, exports: clientMod.exports, WebSocket: FakeWS, location: {protocol: 'http:', host: '127.0.0.1'}, crypto: require('node:crypto'), fetch: async () => ({json: async () => ({authenticated: true})}), setTimeout, clearTimeout});
 const client = new clientMod.exports.ChatClient(() => {}, () => {});
 client.connect();
 const pending = client.call('respond', {requestId: 'r1', threadId: 't1', result: {decision: 'accept'}, userConfirmed: true});
 socket.onclose();
 await assert.rejects(pending, err => err.code === 'CONNECTION_LOST' && err.uncertain === true);
 client.close();
});

test('ChatClient preserves explicit relay uncertainty and handles older relay errors',async()=>{
 const {isApprovalUncertain}=await import('../src/client.js');
 assert.equal(isApprovalUncertain({code:'DEVICE_OFFLINE',uncertain:false}),false);
 for(const code of ['DEVICE_OFFLINE','DEVICE_RECONNECTED','TIMEOUT','APPROVAL_OUTCOME_UNKNOWN']) {
  assert.equal(isApprovalUncertain({code}),true);
 }
 assert.equal(isApprovalUncertain({code:'PERMISSION_DENIED'}),false);
});
