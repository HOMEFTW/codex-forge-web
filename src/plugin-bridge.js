export function handleLocalPanelRequest(view,request,{reply,close,mode}){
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
export function localPanelCapabilities(result){
 const denied={...result?.denied};delete denied['panels.close'];
 return {...result,denied};
}
