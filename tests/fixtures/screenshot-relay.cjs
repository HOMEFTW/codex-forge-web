const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{once}=require('node:events');
const {fixture}=require('../../../codex-forge/tests/fixtures/desktop-screenshot-host.cjs');
const {createRelay,passwordRecord}=require('../../relay/server.cjs');
async function createScreenshotRelay({port=0}={}){
 const cleanup=[],f=await fixture({after:fn=>cleanup.push(fn)}),bytes=fs.readFileSync(path.join(__dirname,'screenshot.jpg'));
 let holding=false;const held=[];
 const image={isEmpty:()=>false,getSize:()=>({width:960,height:540}),toJPEG:()=>bytes};
 f.electron.desktopCapturer.getSources=async options=>{f.captures.push(options);if(holding)await new Promise(resolve=>held.push(resolve));return [{display_id:'42',name:'Synthetic fixture',thumbnail:image}];};
 const original=f.native.connection.sendInternalRequest;
 f.native.connection.sendInternalRequest=async message=>{
  if(['thread/list','project/list'].includes(message.method))return {result:{data:[]}};
  if(message.method==='model/list')return {result:{data:[{id:'fixture',model:'fixture',displayName:'隔离模型',supportedReasoningEfforts:[{reasoningEffort:'medium'}]}]}};
  return original.call(f.native.connection,message);
 };
 const origin='http://127.0.0.1'+(port?':'+port:''),password='isolated-screenshot',token=crypto.randomBytes(32).toString('hex');
 const relay=createRelay({origin,deviceToken:token,...passwordRecord(password),webRoot:path.resolve(__dirname,'../../dist/web')});
 // Windows can assign an ephemeral port blocked by the browser/Fetch port policy.
 for(;;){
  relay.server.listen(port,'127.0.0.1');await once(relay.server,'listening');
  try{await fetch('http://127.0.0.1:'+relay.server.address().port+'/healthz');break;}
  catch(error){if(port||error.cause?.message!=='bad port')throw error;await new Promise(resolve=>relay.server.close(resolve));}
 }
 const url='http://127.0.0.1:'+relay.server.address().port,{createConnector}=require('../../dist/plugin/backend.cjs');
 const connector=createConnector({request:(...args)=>f.rpc(...args)},{connectionFile:path.join(f.root,'screen-connection.json'),allowLocal:true});await connector.configure({url,token});
 const until=Date.now()+5000;while(!connector.status().connected&&Date.now()<until)await new Promise(r=>setTimeout(r,10));if(!connector.status().connected)throw Error('Screenshot fixture not connected');
 const release=()=>{holding=false;for(const resolve of held.splice(0))resolve();};
 return {...f,url,origin,password,connector,bytes,hold:()=>{holding=true;},release,async close(){release();await connector.stop();await relay.close();for(const fn of cleanup.reverse())await fn();}};
}
module.exports={createScreenshotRelay};
