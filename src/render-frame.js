const hostOrigin=new URL(location.href).origin;
const root=document.getElementById('preview-root');
let version=0,lastHtml=null;
const send=(type,extra={})=>parent.postMessage({type,...extra},hostOrigin);
new ResizeObserver(()=>send('forge-preview-height',{height:Math.ceil(root.getBoundingClientRect().height)+24})).observe(root);
window.addEventListener('message',async event=>{
 if(event.source!==parent||event.origin!==hostOrigin||event.data?.type!=='forge-preview-render')return;
 const data=event.data,current=++version;
 document.documentElement.dataset.theme=data.theme==='light'?'light':'dark';
 try{
  if(typeof data.diagram==='string'){
   if(!window.mermaid){await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/mermaid.js';script.onload=resolve;script.onerror=()=>reject(Error('图表组件加载失败'));document.head.append(script);});}
   window.mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:data.theme==='light'?'default':'dark',suppressErrorRendering:true});
   const {svg}=await window.mermaid.render('diagram-'+current,data.diagram);
   if(current===version)root.innerHTML=svg;
  }else if(typeof data.html==='string'){
   if(lastHtml===data.html)return;
   lastHtml=data.html;
   root.replaceChildren();
   const template=document.createElement('template');template.innerHTML=data.html;
   // Sandbox and the HTTP CSP remain authoritative even for user-authored scripts.
   for(const script of template.content.querySelectorAll('script'))script.dataset.previewScript='true';
   root.append(template.content);
   for(const old of root.querySelectorAll('script[data-preview-script]')){
    const script=document.createElement('script');for(const attr of old.attributes)if(attr.name!=='data-preview-script')script.setAttribute(attr.name,attr.value);
    script.textContent=old.textContent;if(script.src){script.async=false;await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=()=>reject(Error('预览引用的脚本未能加载'));old.replaceWith(script);});}else old.replaceWith(script);
   }
  }
  send('forge-preview-height',{height:Math.ceil(root.scrollHeight)+24});
 }catch(error){send('forge-preview-error',{message:error.message});}
});
let widgetState=null;
window.openai={get widgetState(){return widgetState;},setWidgetState:async value=>{widgetState=value;},sendFollowUpMessage:async()=>{throw Error('请在网页聊天输入框发送后续指令。');}};
window.addEventListener('error',e=>send('forge-preview-error',{message:e.message}));
window.addEventListener('unhandledrejection',e=>send('forge-preview-error',{message:e.reason?.message||'预览脚本执行失败'}));
send('forge-preview-ready');
