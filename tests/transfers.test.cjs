'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {createTransfers,capability}=require('../plugin/transfers.cjs');
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'forge-transfers-'));const service=createTransfers(root);t.after(()=>{service.stop();fs.rmSync(root,{recursive:true,force:true});});return {root,service};}
test('arbitrary binary round trip, duplicate names, zero bytes and restart persistence',async t=>{
 const {root,service}=fixture(t),{uploadFile,downloadFile}=await import('../src/transfer-client.js');
 const call=async(method,params)=>service[method.split('/')[1]](params);
 const data=crypto.randomBytes(700123),file=new File([data],'报告.zip'),progress=[];
 const a=await uploadFile(call,file,capability,{onProgress:n=>progress.push(n)});
 assert.deepEqual(progress,[0,262144,524288,700123]);assert.equal(a.sha256,crypto.createHash('sha256').update(data).digest('hex'));assert.deepEqual(fs.readFileSync(a.path),data);
 const b=await uploadFile(call,file,capability);assert.notEqual(a.path,b.path);
 const empty=await uploadFile(call,new File([],'空文件.txt'),capability);assert.equal(empty.size,0);
 const metadata=await uploadFile(call,new File(['test'],'metadata.json'),capability);assert.equal(fs.readFileSync(metadata.path,'utf8'),'test');
 service.stop();const restart=createTransfers(root);t.after(()=>restart.stop());
 assert.equal(restart.list().files.length,4);assert.equal(restart.list({cursor:4}).files.length,0);
 const download=await downloadFile(async(method,p)=>restart.read(p),'transfer/read',{id:a.id});
 assert.deepEqual(Buffer.from(await download.blob.arrayBuffer()),data);assert.equal(download.name,file.name);
 assert.equal((await downloadFile(call,'transfer/read',{id:empty.id})).blob.size,0);
});
test('rejects paths, device filenames, invalid sizes, IDs, offsets and malformed chunks',t=>{
 const {service}=fixture(t);
 for(const name of ['../x','..','a/b','a\\b','C:x','nul','COM1.txt','lpt².log','a.','a ','x\0z',' a','x'.repeat(181)])assert.throws(()=>service.create({name,size:0}),/文件名/);
 for(const size of [-1,0.5,Infinity,capability.maxBytes+1])assert.throws(()=>service.create({name:'x',size}),/64 MB/);
 for(const method of ['write','read','finish','cancel'])assert.throws(()=>service[method]({id:'../connection.json'}),/编号/);
 const {id}=service.create({name:'valid.txt',size:4});
 assert.throws(()=>service.finish({id}),/完整/);assert.throws(()=>service.read({id}),/尚未/);
 for(const offset of [-1,1,0.5])assert.throws(()=>service.write({id,offset,data:'YQ=='}),/位置/);
 for(const data of ['','a','!!!!','Y===','YR==','YQ=','YQ==\n'])assert.throws(()=>service.write({id,offset:0,data}),/分块无效/);
 assert.throws(()=>service.write({id,offset:0,data:Buffer.alloc(capability.chunkBytes+1).toString('base64')}),/分块/);
 assert.throws(()=>service.write({id,offset:0,data:Buffer.alloc(5).toString('base64')}),/声明大小/);
 assert.equal(service.write({id,offset:0,data:'YWJjZA=='}).nextOffset,4);const file=service.finish({id});
 assert.equal(service.finish({id}).path,file.path);assert.throws(()=>service.read({id,offset:5}),/位置/);
 assert.equal(service.cancel({id}).cancelled,false);assert.equal(fs.existsSync(file.path),true);
 fs.writeFileSync(file.path,'changed');assert.throws(()=>service.read({id}),/变化/);
});
test('cancel, stop, aborted uploads and failed writes remove incomplete files',async t=>{
 const {root,service}=fixture(t),{uploadFile}=await import('../src/transfer-client.js');
 const upload=service.create({name:'x',size:10});service.write({...upload,offset:0,data:'YQ=='});
 assert.equal(service.cancel(upload).cancelled,true);assert.equal(service.cancel(upload).cancelled,false);assert.equal(fs.existsSync(path.join(root,upload.id)),false);
 service.create({name:'y',size:2});service.stop();assert.deepEqual(fs.readdirSync(root),[]);
 const controller=new AbortController();
 await assert.rejects(uploadFile(async(method,p)=>{const value=service[method.split('/')[1]](p);if(method==='transfer/write')controller.abort();return value;},new File([Buffer.alloc(600000)],'test.bin'),capability,{signal:controller.signal}),{name:'AbortError'});
 assert.deepEqual(fs.readdirSync(root),[]);
 await assert.rejects(uploadFile(async(method,p)=>{if(method==='transfer/write')throw Error('offline');return service[method.split('/')[1]](p);},new File(['x'],'test.txt'),capability),/offline/);
 assert.deepEqual(fs.readdirSync(root),[]);
});
test('chat file list shares message authorization parser and excludes URLs and generated file IDs',async()=>{
 const {chatFiles}=await import('../src/transfer-client.js');
 const files=chatFiles([{id:'a',turnId:'t',type:'agentMessage',text:'[local](</tmp/test.txt>) [website](https://example.com/x) [source](D:/Code/x.js:20)'},{id:'b',turnId:'t',type:'imageGeneration',fileId:'private-id'},{id:'c',turnId:'t',type:'userMessage',content:[{type:'text',text:'[upload](<D:/Code/中文.zip>)'}]}]);
 assert.deepEqual(files.map(f=>f.name),['test.txt','x.js','中文.zip']);
});
test('uploaded chat attachments keep binary files as authorized paths and images as native image inputs',async()=>{
 const {transferAttachment,chatFiles}=await import('../src/transfer-client.js');
 const file={id:'upload',name:'报告 [1] 100%#.zip',path:'D:\\uploads\\报告 [1] 100%#.zip'};
 const attachment=transferAttachment(file);assert.equal(attachment.transferId,file.id);assert.equal(attachment.input.type,'text');
 const links=chatFiles([{id:'message',turnId:'turn',type:'userMessage',content:[attachment.input]}]);
 assert.equal(links.length,1);assert.equal(decodeURIComponent(links[0].reference),file.path.replaceAll('\\','/'));
 assert.deepEqual(transferAttachment({...file,name:'photo.png'},true).input,{type:'localImage',path:file.path});
});
test('a fresh process recovers interrupted uploads without deleting completed or unfamiliar data',async t=>{
 const {root,service}=fixture(t),{spawnSync}=require('node:child_process');
 const child=spawnSync(process.execPath,['-e',`const {createTransfers}=require(process.argv[1]);const s=createTransfers(process.argv[2]);const a=s.create({name:'pending.bin',size:10});s.write({id:a.id,offset:0,data:'YQ=='});const b=s.create({name:'done.txt',size:0});s.finish(b);process.exit(0);`,require.resolve('../plugin/transfers.cjs'),root],{encoding:'utf8'});
 assert.equal(child.status,0,child.stderr);assert.equal(fs.readdirSync(root).length,2);
 const unknown=path.join(root,crypto.randomUUID());fs.mkdirSync(path.join(unknown,'files'),{recursive:true});fs.writeFileSync(path.join(unknown,'upload.part'),'partial');fs.writeFileSync(path.join(unknown,'files','keep.txt'),'retain');
 const other=path.join(root,'not-a-transfer');fs.mkdirSync(other);fs.writeFileSync(path.join(other,'keep.txt'),'retain');
 const recovered=createTransfers(root);t.after(()=>recovered.stop());
 assert.equal(fs.readdirSync(root).length,3);assert.equal(recovered.list().files.length,1);
 assert.equal(fs.readFileSync(path.join(unknown,'files','keep.txt'),'utf8'),'retain');assert(fs.existsSync(other));
});
