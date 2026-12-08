'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {once}=require('node:events'),{WebSocket}=require('ws');
const {createRelay,passwordRecord}=require('../relay/server.cjs');
const {createRunner}=require('../relay/codex-runner.cjs');

test('real Codex CLI streams and reloads a server thread while the desktop is offline', {skip:!process.env.FORGE_RUNNER_CODEX,timeout:35000},async t=>{
  const scratch=path.resolve(__dirname,'../output');fs.mkdirSync(scratch,{recursive:true});
  const root=fs.mkdtempSync(path.join(fs.realpathSync(scratch),'cli-test-'));
  const work=path.join(root,'work');fs.mkdirSync(work);
  const samples=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/server-attachments.json'),'utf8'));
  const png=Buffer.from(samples['reference.png'],'base64');
  const output=path.join(work,'output','proof.png');fs.mkdirSync(path.dirname(output));fs.writeFileSync(output,png);
  const imageRef=output.replaceAll('\\','/');
  const imageReply='SERVER_CLI_TEST_OK\n\n![proof](<'+imageRef+'>)';
  const observed=[];
  const provider=http.createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    if(req.url!=='/v1/responses'){res.writeHead(404).end('{}');return;}
    const input=JSON.parse(Buffer.concat(chunks));observed.push({input,authorization:req.headers.authorization});
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    const emit=(type,value)=>res.write(`event: ${type}\ndata: ${JSON.stringify({type,...value})}\n\n`);
    const id='msg-'+crypto.randomUUID();
    const item={id,type:'message',role:'assistant',content:[{type:'output_text',text:imageReply,annotations:[]}],status:'completed'};
    emit('response.created',{response:{id:'resp-'+id,status:'in_progress'}});
    emit('response.output_item.added',{output_index:0,item:{...item,content:[],status:'in_progress'}});
    emit('response.output_text.delta',{item_id:id,output_index:0,content_index:0,delta:imageReply});
    emit('response.output_item.done',{output_index:0,item});
    emit('response.completed',{response:{id:'resp-'+id,object:'response',model:input.model,status:'completed',output:[item],usage:{input_tokens:12,output_tokens:6,total_tokens:18}}});
    res.end();
  });
  provider.listen(0,'127.0.0.1');await once(provider,'listening');
  t.after(()=>new Promise(resolve=>{provider.close(resolve);provider.closeAllConnections();}));
  const model='gpt-6.2-sol',key='only-for-local-test';
  const template=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/model-template.json'),'utf8'));
  const secondModel='gpt-6-astra';
  fs.writeFileSync(path.join(root,'models.json'),JSON.stringify({models:[
    {...template,slug:model,display_name:model,priority:1,service_tiers:[{id:'priority',name:'Fast',description:'Priority processing'},{id:'ultrafast',name:'Ultrafast',description:'Highest speed tier'}],additional_speed_tiers:['fast','ultrafast']},
    {...template,slug:secondModel,display_name:secondModel,priority:2,service_tiers:[{id:'priority',name:'Fast',description:'Priority processing'},{id:'ultrafast',name:'Ultrafast',description:'Highest speed tier'}],additional_speed_tiers:['fast','ultrafast']}
  ]}));
  fs.writeFileSync(path.join(root,'config.toml'),[
    `model = "${model}"`,'model_provider = "forge_web_responses"',`model_catalog_json = ${JSON.stringify(path.join(root,'models.json'))}`,
    'approval_policy = "never"','[model_providers.forge_web_responses]','name = "Local Test"',
    `base_url = "http://127.0.0.1:${provider.address().port}/v1"`,'env_key = "FORGE_CODEX_PROVIDER_KEY"','wire_api = "responses"','requires_openai_auth = false',''
  ].join('\n'));
  const origin='http://127.0.0.1',token=crypto.randomBytes(32).toString('hex');
  const relay=createRelay({origin,deviceToken:crypto.randomBytes(32).toString('hex'),serverDeviceToken:token,...passwordRecord('runner-test-password')});
  relay.server.listen(0,'127.0.0.1');await once(relay.server,'listening');
  t.after(()=>relay.close());
  const httpUrl=origin+':'+relay.server.address().port,wsUrl=httpUrl.replace('http','ws');
  const runner=createRunner({binary:process.env.FORGE_RUNNER_CODEX,cwd:work,url:wsUrl+'/ws/device',token,env:{...process.env,CODEX_HOME:root,FORGE_CODEX_PROVIDER_KEY:key}});
  t.after(async()=>{runner.close();await runner.done;if(path.dirname(root)===fs.realpathSync(scratch))await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
  await runner.started;
  const login=await fetch(httpUrl+'/api/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({password:'runner-test-password'})});
  const ws=new WebSocket(wsUrl+'/ws/browser?runtime=server',{headers:{Origin:origin,Cookie:login.headers.get('set-cookie')}});
  const frames=[],waiting=[];
  ws.on('message',data=>{const msg=JSON.parse(data),index=waiting.findIndex(([match])=>match(msg));if(index<0)frames.push(msg);else waiting.splice(index,1)[0][1](msg);});
  const next=match=>{const index=frames.findIndex(match);return index>=0?Promise.resolve(frames.splice(index,1)[0]):new Promise(resolve=>waiting.push([match,resolve]));};
  await once(ws,'open');
  assert.deepEqual((await next(msg=>msg.type==='status'&&msg.online)).runtimes,{desktop:false,server:true});
  const call=async(method,params={})=>{
    const id=crypto.randomUUID();ws.send(JSON.stringify({type:'call',id,method,params}));
    const reply=await next(msg=>msg.type==='reply'&&msg.id===id);
    if(reply.error)throw Object.assign(Error(reply.error.message),{code:reply.error.code});return reply.result;
  };
  const boot=await call('bootstrap');assert.equal(boot.configured,true);assert.equal(boot.defaults.cwd,fs.realpathSync(work));
  const {uploadFile,downloadFile,transferAttachment}=await import('../src/transfer-client.js');
  assert.equal(boot.fileTransfer.maxBytes,64*1024*1024);
  const attachments=[];
  const savedPaths=[];
  for(const [name,base64] of Object.entries(samples)){
    const bytes=Buffer.from(base64,'base64');
    const saved=await uploadFile(call,new File([bytes],name),boot.fileTransfer);
    assert.deepEqual(fs.readFileSync(saved.path),bytes);savedPaths.push(saved.path);
    const download=await downloadFile(call,'transfer/read',{id:saved.id});
    assert.deepEqual(Buffer.from(await download.blob.arrayBuffer()),bytes);
    attachments.push(transferAttachment(saved,name.endsWith('.png'),'服务器').input);
  }
  assert.equal((await call('transfer/list')).files.length,3);
  const {spawnSync}=require('node:child_process');
  const parsed=spawnSync(process.platform==='win32'?'python':'python3',['-c',[
    'import sys, zipfile, struct, zlib, xml.etree.ElementTree as ET',
    'with zipfile.ZipFile(sys.argv[1]) as doc:',
    ' print(next(ET.fromstring(doc.read("word/document.xml")).itertext()))',
    'with zipfile.ZipFile(sys.argv[3]) as archive:',
    ' print(archive.read("sample/check.txt").decode())',
    'p=open(sys.argv[2], "rb").read()',
    'assert p[:8] == bytes([137,80,78,71,13,10,26,10]) and p[37:41] == b"IDAT"',
    'w,h=struct.unpack(">II",p[16:24])',
    'pixels=zlib.decompress(p[41:41+int.from_bytes(p[33:37], "big")])',
    'assert (w,h)==(16,16) and pixels[1:4]==bytes([204,40,20])',
    'print("PNG_16x16_RED")',
  ].join('\n'),...savedPaths],{encoding:'utf8'});
  assert.equal(parsed.status,0,parsed.stderr||parsed.error?.message);
  assert.deepEqual(parsed.stdout.trim().split(/\r?\n/),['FORGE_DOC_4261','FORGE_ZIP_7315','PNG_16x16_RED']);
  await assert.rejects(call('transfer/create',{name:'../x',size:1}),/文件名/);
  await assert.rejects(call('transfer/create',{name:'too-large.zip',size:boot.fileTransfer.maxBytes+1}),/64 MB/);
  const listedModels=(await call('model/list')).data;
  assert.deepEqual(listedModels.map(entry=>entry.model),[model,secondModel]);
  assert.equal(listedModels[0].isDefault,true);assert.equal(listedModels[1].isDefault,false);
  await assert.rejects(call('config/read'),{code:'METHOD_NOT_FOUND'});
  await assert.rejects(call('thread/start',{cwd:root}),{code:'OUTSIDE_WORKSPACE'});
  const {thread}=await call('thread/start',{model,cwd:work,serviceTier:null,approvalPolicy:'never',sandbox:'danger-full-access'});
  await assert.rejects(call('turn/start',{threadId:thread.id,input:[{type:'localImage',path:output}]}),{code:'OUTSIDE_WORKSPACE'});
  const {turn}=await call('turn/start',{threadId:thread.id,model,effort:'medium',input:[{type:'text',text:'Reply with the test marker.'},...attachments]});
  const delta=await next(msg=>msg.event?.method==='item/agentMessage/delta');
  assert.equal(delta.event.params.delta,imageReply);
  const complete=await next(msg=>msg.event?.method==='turn/completed');
  assert.equal(complete.event.params.turn.status,'completed');
  assert.equal(observed[0].authorization,'Bearer '+key);assert.equal(observed[0].input.model,model);
  const page=await call('thread/turns/list',{threadId:thread.id,limit:1,itemsView:'summary',sortDirection:'desc'});
  assert.equal(page.data[0].id,turn.id);
  const history=await call('thread/items/list',{threadId:thread.id,turnId:turn.id,limit:30,sortDirection:'desc'});
  const message=history.data.find(entry=>entry.item.text?.startsWith('SERVER_CLI_TEST_OK'));
  assert(message);
  const wire=JSON.stringify(observed[0].input.input);
  for(const marker of ['report.docx','archive.zip','input_image'])assert(wire.includes(marker),marker);
  const preview=await call('attachment/read',{threadId:thread.id,turnId:turn.id,itemId:message.item.id,reference:imageRef});
  assert.equal(preview.mime,'image/png');assert.deepEqual(Buffer.from(preview.data,'base64'),png);
  await assert.rejects(call('attachment/read',{threadId:thread.id,turnId:turn.id,itemId:message.item.id,reference:root+'/config.toml'}),{code:'INVALID_ATTACHMENT'});
  const deadline=Date.now()+3000;
  let listed=false;
  do{
    const list=await call('thread/list',{limit:50,sourceKinds:['cli','vscode','exec','appServer','unknown']});
    listed=list.data.some(entry=>entry.id===thread.id);
    if(!listed)await new Promise(resolve=>setTimeout(resolve,50));
  }while(!listed&&Date.now()<deadline);
  assert(listed,'Completed server thread should appear in the sidebar list');
});
