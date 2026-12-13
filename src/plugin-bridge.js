export function roomLinkTarget(view, data) {
 if (!view?.nativeRoom || view.pluginId !== 'forge.agent-room' || data?.type !== 'forge-room-link' || typeof data.href !== 'string') return null;
 try {
  const url = new URL(data.href);
  return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
 } catch { return null; }
}

export function handleLocalPanelRequest(view,request,{reply,close,mode}){
 if(view.nativeRoom&&request.method==='capabilities.get'){
  reply(localPanelCapabilities({...view.context,web:{backendMethods:view.methods}},view));return true;
 }
 if(view.nativeRoom&&request.method==='context.get'){
  reply({...view.context,cwd:null,pluginId:view.pluginId,source:'web'});return true;
 }
 if(view.bridge==='sdk'&&request.method==='rpc.cancel'&&!view.cancellable){reply({cancelled:false});return true;}
 if(view.bridge==='sdk'&&request.method==='panels.close'){
  if(request.args?.id!==view.panelId)throw Object.assign(Error('只能关闭当前插件页面'),{code:'PANEL_MISMATCH'});
  reply({closed:true});close();return true;
 }
 if(view.bridge==='fastCanvas'&&request.method==='close'){reply({closed:true});close();return true;}
 if(view.bridge==='fastCanvas'&&request.method==='mode'){
  const value=request.args?.mode==='expanded'?'expanded':'right';mode(value);reply({mode:value});return true;
 }
 return false;
}
const roomApprovalEnabled=view=>view?.bridge==='sdk'&&view.pluginId==='forge.agent-room'&&view.panelId==='main'&&view.roomApprovals===1;
export function roomApprovalTarget(view,message){
 const target=message?.forgeAgentRoomReview,validId=id=>typeof id==='string'&&/^[\w-]{1,100}$/.test(id);
 if(!roomApprovalEnabled(view)||!target||Object.keys(target).length!==2||!validId(target.roomId)||!validId(target.approvalId))return null;
 return {handle:view.handle,roomId:target.roomId,approvalId:target.approvalId};
}
export function localPanelCapabilities(result,view){
 const denied={...result?.denied};delete denied['panels.close'];
 return {...result,denied,...roomApprovalEnabled(view)&&{web:{...result?.web,roomApprovals:1}}};
}
export function panelCall(view,request){
 if(view.nativeRoom){
  const cancel=request.method==='rpc.cancel',method=cancel?request.method:request.args?.method;
  if(!cancel&&(request.method!=='backend.call'||!view.methods.includes(method)))throw Object.assign(Error('聊天室未开放此方法'),{code:'PERMISSION_DENIED'});
  return {action:'room.call',handle:view.handle,method,args:(cancel?request.args:request.args.args)||{},requestId:request.id};
 }
 return {action:'call',handle:view.handle,method:request.method,args:request.args||{},...(view.bridge==='sdk'&&view.cancellable?{requestId:request.id}:{})};
}
export function allowsPanelEvent(view,event){
 // Older API 7 hosts enforce the allowlist but do not return it in open().
 return view.bridge!=='sdk'||event?.name==='settings.changed'||!Array.isArray(view.events)||view.events.includes(event?.name);
}
export function panelThemeEvent(theme,style){
 const tokens=Object.fromEntries(Object.entries({background:'bg',foreground:'text',surface:'surface',border:'line',muted:'muted'}).map(([target,source])=>['--forge-'+target,style.getPropertyValue('--'+source).trim()]));
 return {forgePluginEvent:{name:'theme.changed',value:{id:theme,tokens}}};
}
