const hostConfig=require('../../codex-forge/forge.config.json');
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {ForgeRegistry}=require('../../codex-forge/runtime/forge-registry.cjs');
const {pluginResponse}=require('../../codex-forge/runtime/forge-content.cjs');
const distRoot=path.resolve(__dirname,'..',process.env.FORGE_WEB_BUILD_DIR||'dist');

test('built panel runs the real SDK and wires all connection buttons to the host',async t=>{
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'forge-web-panel-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const bundledRoot=path.join(root,'bundled');fs.mkdirSync(bundledRoot);
 fs.cpSync(path.join(distRoot,'plugin'),path.join(bundledRoot,'forge.web-chat'),{recursive:true});
 const registry=new ForgeRegistry({root:path.join(root,'data'),bundledRoot,versions:{forge:hostConfig.version,codex:hostConfig.codexVersion,apiVersion:hostConfig.apiVersion}});
 registry.setEnabled('forge.web-chat',true);registry.recordReview('forge.web-chat');
 const response=pluginResponse(registry,'codex-forge://plugin/forge.web-chat/main');
 assert.equal(response.status,200);
 const html=await response.text();
 assert.match(html,/<button\b(?=[^>]*\bid="save")(?=[^>]*\btype="button")[^>]*>/);
 const elements=Object.fromEntries(['status','dot','url','token','error','form','save','retry','disconnect','open'].map(id=>[id,{value:'',textContent:'',classList:{toggle(){}}}]));
 let formValid=true;elements.form.reportValidity=()=>formValid;
 const handlers=new Map(),calls=[],errors=[],intervals=new Set();
 let state={connected:false,configured:false,url:'',error:null};
 const sandbox={
  console:{error:error=>errors.push(String(error))},setTimeout,clearTimeout,
  setInterval:callback=>{intervals.add(callback);return callback},clearInterval:callback=>intervals.delete(callback),
  document:{getElementById:id=>elements[id],activeElement:null,documentElement:{style:{removeProperty(){},setProperty(){}}}},
  addEventListener:(name,handler)=>handlers.set(name,handler),
 };
 sandbox.window=sandbox;
 sandbox.parent={postMessage:({forgePluginRequest:request})=>{
  calls.push({method:request.method,args:request.args});let result={};
  if(request.method==='context.get')result={threadId:'panel-fixture',generation:1};
  if(request.method==='backend.call'){
   if(request.args.method==='configure')state={connected:true,configured:true,url:request.args.args.url,error:null};
   if(request.args.method==='disconnect')state={connected:false,configured:false,url:'',error:null};
   result={...state};
  }
  queueMicrotask(()=>handlers.get('message')({source:sandbox.parent,data:{forgePluginReply:{id:request.id,result}}}));
 }};
 const context=vm.createContext(sandbox);
 for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/gi))vm.runInContext(match[1],context);
 t.after(()=>handlers.get('message')?.({source:sandbox.parent,data:{forgePluginEvent:{name:'dispose'}}}));
 await new Promise(setImmediate);
 assert.equal(elements.status.textContent,'尚未配置');
 elements.url.value='https://example.test';elements.token.value='fixture-token'.repeat(4);
 formValid=false;await elements.save.onclick();assert.equal(calls.some(call=>call.args.method==='configure'),false);
 formValid=true;await elements.save.onclick();
 assert.equal(elements.status.textContent,'已连接，网页可用');assert.equal(elements.token.value,'');
 await elements.open.onclick();
 assert.equal(calls.find(call=>call.method==='browser.open').args.url,'https://example.test');
 await elements.retry.onclick();await elements.disconnect.onclick();
 assert.equal(elements.status.textContent,'尚未配置');assert.equal(elements.url.value,'');
 assert.deepEqual(calls.filter(call=>call.method==='backend.call').map(call=>call.args.method),['status','configure','status','reconnect','status','disconnect','status']);
 elements.url.value='https://example.test';elements.token.value='fixture-token'.repeat(4);
 let prevented=false;await elements.form.onkeydown({key:'Enter',isComposing:false,target:{matches:()=>true},preventDefault(){prevented=true}});
 assert.equal(prevented,true);assert.equal(elements.status.textContent,'已连接，网页可用');
 await handlers.get('message')({source:sandbox.parent,data:{forgePluginEvent:{name:'dispose'}}});
 assert.equal(intervals.size,0);assert.deepEqual(errors,[]);
});
