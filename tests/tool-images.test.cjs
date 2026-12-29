'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {toolImages}=require('../plugin/tool-images.cjs');
const threadId='00000000-1111-2222-3333-444444444444',turnId='turn',itemId='tool';
const row=(type,payload)=>JSON.stringify({type,payload})+'\n';
const meta=(extra={})=>row('session_meta',{id:threadId,...extra});
const data=Buffer.alloc(270000,42);
const output=(id=itemId,call='A')=>row('turn_context',{turn_id:turnId})+
 row('response_item',{type:'custom_tool_call',name:'exec',call_id:'A'})+
 row('event_msg',{type:'item_completed',thread_id:threadId,turn_id:turnId,item:{type:'McpToolCall',id,server:'node_repl',tool:'js'}})+
 row('response_item',{type:'custom_tool_call_output',call_id:call,output:[
  {type:'input_text',text:'secret'},{type:'input_image',image_url:'data:image/jpeg;base64,'+data.toString('base64')},
  {type:'input_image',image_url:'file:///no'},{type:'input_image',image_url:'data:image/png;base64,YQ=='}
 ]});
const params={threadId,turnId,itemId,reference:'forge-tool-image:0'};
function fixture(t,content){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'tool-images-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'sessions','2026','12','01');fs.mkdirSync(dir,{recursive:true});
 const file=path.join(dir,'rollout-2026-12-01-'+threadId+'_new.jsonl');
 fs.writeFileSync(file,content);
 const part={type:'text',text:'{"content":[{"type":"image","data":"x…100 chars truncated…'};
 const item={type:'mcpToolCall',id:itemId,server:'node_repl',tool:'js',result:{content:[part]}};
 const page={data:[{turnId,item}]};
 const api=toolImages({request:async(method,q)=>{
  assert.equal(method,'remoteChat.request');
  if(q.method==='thread/read')return {thread:{id:threadId,path:file}};
  assert.equal(q.method,'thread/items/read');
  return page;
 }});
 return {api,item,part,page,dir,file};
}
test('recover multiple images in chunks only for a matching clipped tool call',async t=>{
 const {api,item,page,part}=fixture(t,meta()+output());
 await api.decorate(threadId,page);assert.equal(item.originalImageCount,2);
 const first=await api.read(params),second=await api.read({...params,offset:first.nextOffset});
 assert.equal(first.nextOffset,256*1024);assert.equal(second.nextOffset,first.size);
 assert.deepEqual(Buffer.concat([first,second].map(r=>Buffer.from(r.data,'base64'))),data);
 assert.equal((await api.read({...params,reference:'forge-tool-image:1'})).data,'YQ==');
 for(const bad of [{threadId:'other'},{turnId:'other'},{itemId:'other'},{offset:-1},{reference:'forge-tool-image:'},{reference:'forge-tool-image:2'},{reference:'C:/private.png'}]){
  await assert.rejects(api.read({...params,...bad}));
 }
 part.text='{"content":[{"type":"image","data":"YQ=="}]}';
 delete item.originalImageCount;
 await api.decorate(threadId,page);assert.equal(item.originalImageCount,undefined);
 await assert.rejects(api.read(params));
});
test('reject mismatched output or session and refresh after a late output arrives',async t=>{
 const {api,item,page,file}=fixture(t,meta()+output(itemId,'wrong'));
 await api.decorate(threadId,page);assert.equal(item.originalImageCount,0);
 await assert.rejects(api.read(params));
 fs.appendFileSync(file,output());
 await api.decorate(threadId,page);assert.equal(item.originalImageCount,2);
 fs.writeFileSync(file,meta({id:'another'})+output());
 await assert.rejects(api.read(params));
});
test('after editing a question only the retained portion of the previous segment is visible',async t=>{
 const retained=meta()+output();
 const {api,dir,item,page}=fixture(t,meta({history_base:{thread_id:threadId,end_byte_offset:Buffer.byteLength(retained)}}));
 fs.writeFileSync(path.join(dir,'rollout-2026-12-01-'+threadId+'.jsonl'),retained+output('removed'));
 await api.decorate(threadId,page);assert.equal(item.originalImageCount,2);
 item.id='removed';await api.decorate(threadId,page);assert.equal(item.originalImageCount,0);
 await assert.rejects(api.read({...params,itemId:'removed'}));
});
