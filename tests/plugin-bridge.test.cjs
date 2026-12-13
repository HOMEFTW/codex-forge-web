const {test}=require('node:test'),assert=require('node:assert/strict');
test('only a native agent room can preview ordinary web links',async()=>{
 const {roomLinkTarget}=await import('../src/plugin-bridge.js');
 const view={nativeRoom:true,pluginId:'forge.agent-room'};
 const message={type:'forge-room-link',href:'https://example.org/docs'};
 assert.equal(roomLinkTarget(view,message),message.href);
 assert.equal(roomLinkTarget({...view,nativeRoom:false},message),null);
 assert.equal(roomLinkTarget({...view,pluginId:'other'},message),null);
 for(const href of ['javascript:void(0)','file:///C:/docs','/relative','https://a@example.org','data:text/html,hi'])
  assert.equal(roomLinkTarget(view,{...message,href}),null);
});
test('SDK panels.close replies then closes only the current panel without a native call',async()=>{
 const {handleLocalPanelRequest}=await import('../src/plugin-bridge.js');const events=[];
 const handlers={reply:result=>events.push(['reply',result]),close:()=>events.push(['close']),mode:value=>events.push(['mode',value])};
 assert.equal(handleLocalPanelRequest({bridge:'sdk',panelId:'main'},{method:'panels.close',args:{id:'main'}},handlers),true);
 assert.deepEqual(events,[['reply',{closed:true}],['close']]);events.length=0;
 for(const args of [{id:'other'},{}])assert.throws(()=>handleLocalPanelRequest({bridge:'sdk',panelId:'main'},{method:'panels.close',args},handlers),{code:'PANEL_MISMATCH'});
 assert.deepEqual(events,[]);
 assert.equal(handleLocalPanelRequest({bridge:'sdk',panelId:'main'},{method:'storage.get',args:{key:'text'}},handlers),false);
 assert.equal(handleLocalPanelRequest({bridge:'fastCanvas'},{method:'mode',args:{mode:'expanded'}},handlers),true);
 assert.deepEqual(events,[['mode','expanded'],['reply',{mode:'expanded'}]]);
});
test('local close is available to SDK while all native capability denials stay intact',async()=>{
 const {localPanelCapabilities}=await import('../src/plugin-bridge.js');
 const original={version:7,denied:{'panels.close':'desktop','panels.open':'desktop','shell.exec':'forbidden'}};
 assert.deepEqual(localPanelCapabilities(original),{version:7,denied:{'panels.open':'desktop','shell.exec':'forbidden'}});
 assert.equal(original.denied['panels.close'],'desktop');
});
test('only a negotiated Agent Room iframe can ask to open, never submit, the web review',async()=>{
 const {localPanelCapabilities,panelCall,roomApprovalTarget}=await import('../src/plugin-bridge.js');
 const view={pluginId:'forge.agent-room',panelId:'main',bridge:'sdk',handle:'parent-handle',roomApprovals:1};
 const open={forgeAgentRoomReview:{roomId:'room-1',approvalId:'approval-1'}};
 assert.deepEqual(roomApprovalTarget(view,open),{handle:view.handle,...open.forgeAgentRoomReview});
 assert.equal(localPanelCapabilities({web:{backendMethods:['read']}},view).web.roomApprovals,1);
 for(const alternative of [{...view,roomApprovals:undefined},{...view,pluginId:'example.other'},{...view,panelId:'settings'}]){
  assert.equal(roomApprovalTarget(alternative,open),null);
  assert.equal(localPanelCapabilities({web:{}},alternative).web.roomApprovals,undefined);
 }
 assert.equal(roomApprovalTarget(view,{forgeAgentRoomReview:{...open.forgeAgentRoomReview,decision:'accept'}}),null);
 assert.equal(roomApprovalTarget(view,{forgeAgentRoomReview:{roomId:'../room',approvalId:'approval-1'}}),null);
 assert.equal(panelCall(view,{method:'approval.respond',args:{userConfirmed:true}}).action,'call');
});
test('theme updates include the current five host tokens for SDK panels',async()=>{
 const {panelThemeEvent}=await import('../src/plugin-bridge.js');
 const event=(theme,palette)=>panelThemeEvent(theme,{getPropertyValue:key=>' '+palette[key]+' '}).forgePluginEvent;
 const colors={'--bg':'#fff','--text':'#222','--surface':'#f3f3f3','--line':'#00000014','--muted':'#707070'};
 assert.deepEqual(event('light',colors),{name:'theme.changed',value:{id:'light',tokens:{'--forge-background':'#fff','--forge-foreground':'#222','--forge-surface':'#f3f3f3','--forge-border':'#00000014','--forge-muted':'#707070'}}});
 assert.equal(event('dark',{...colors,'--bg':'#181818'}).value.tokens['--forge-background'],'#181818');
});
test('SDK calls negotiate cancellation while event allowlists still apply',async()=>{
 const {panelCall,allowsPanelEvent,handleLocalPanelRequest}=await import('../src/plugin-bridge.js');
 const request={id:18,method:'backend.call',args:{method:'events'}},legacy={bridge:'sdk',handle:'old'};
 const current={bridge:'sdk',handle:'new',cancellable:true,events:['plugin.forge.agent-room.changed']};
 assert.deepEqual(panelCall(legacy,request),{action:'call',handle:'old',method:request.method,args:request.args});
 assert.equal(panelCall(current,request).requestId,18);
 assert.equal(panelCall({bridge:'fastCanvas',handle:'canvas'},request).requestId,undefined);
 const cancel={id:19,method:'rpc.cancel',args:{requestId:18}},replies=[];
 const handlers={reply:value=>replies.push(value)};
 assert.equal(handleLocalPanelRequest(legacy,cancel,handlers),true);
 assert.deepEqual(replies,[{cancelled:false}]);
 assert.equal(handleLocalPanelRequest(current,cancel,handlers),false);
 assert.equal(allowsPanelEvent(current,{name:'plugin.forge.agent-room.changed'}),true);
 assert.equal(allowsPanelEvent(current,{name:'settings.changed'}),true);
 assert.equal(allowsPanelEvent(current,{name:'plugin.other.changed'}),false);
 assert.equal(allowsPanelEvent(legacy,{name:'plugin.example.changed'}),true);
});
test('the dedicated workspace routes only declared room methods and negotiates the unchanged frontend locally',async()=>{
 const {panelCall,handleLocalPanelRequest}=await import('../src/plugin-bridge.js');
 const view={bridge:'sdk',nativeRoom:true,pluginId:'forge.agent-room',panelId:'main',roomApprovals:1,handle:'workspace',methods:['read','events'],context:{apiVersion:8,hostApiVersion:8}};
 const replies=[],handlers={reply:result=>replies.push(result)};
 assert.equal(handleLocalPanelRequest(view,{method:'capabilities.get'},handlers),true);
 assert.deepEqual(replies[0].web,{backendMethods:['read','events'],roomApprovals:1});
 assert.equal(handleLocalPanelRequest(view,{method:'context.get'},handlers),true);
 assert.deepEqual(replies[1],{apiVersion:8,hostApiVersion:8,cwd:null,pluginId:'forge.agent-room',source:'web'});
 assert.deepEqual(panelCall(view,{id:4,method:'backend.call',args:{method:'events',args:{roomId:'room',since:0}}}),{action:'room.call',handle:'workspace',method:'events',args:{roomId:'room',since:0},requestId:4});
 assert.deepEqual(panelCall(view,{id:5,method:'rpc.cancel',args:{requestId:4}}),{action:'room.call',handle:'workspace',method:'rpc.cancel',args:{requestId:4},requestId:5});
 for(const method of ['authorize','reviewApproval','unknown'])assert.throws(()=>panelCall(view,{id:6,method:'backend.call',args:{method}}),{code:'PERMISSION_DENIED'});
 assert.throws(()=>panelCall(view,{id:6,method:'approval.respond',args:{userConfirmed:true}}),{code:'PERMISSION_DENIED'});
});
