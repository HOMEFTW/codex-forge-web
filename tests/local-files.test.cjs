'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {createLocalFiles,localCapability}=require('../plugin/local-files.cjs');

function fixture(t,trash=async()=>({recycled:false})){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'local-files-test-'));
 const files=createLocalFiles({trash}),client=crypto.randomUUID();
 const call=(op,args={},owner=client)=>files.request(op,{path:root,...args},owner);
 t.after(()=>{files.close();fs.rmSync(root,{force:true,recursive:true});});
 return {root,files,call,client};
}
test('manage disk files in chunks without overwriting any existing path',async t=>{
 const {call,root}=fixture(t);
 const {uploadFile,downloadFile}=await import('../src/transfer-client.js');
 const rpc=(op,args)=>call(op.split('/')[1],args);
 const disks=await call('list',{path:''});
 assert(disks.entries.some(row=>row.drive&&row.path.toLowerCase()===path.parse(root).root.toLowerCase()));
 const dir=await call('mkdir',{name:'收件 箱'});
 const name='二进制 #&%.bin',bytes=crypto.randomBytes(530013),file=new File([bytes],name);
 await uploadFile(rpc,file,localCapability);
 await assert.rejects(uploadFile(rpc,file,localCapability),/同名/);
 const entry=(await call('list',{filter:'二进制'})).entries[0];
 const download=await downloadFile(rpc,'files/read',entry);
 assert.deepEqual(Buffer.from(await download.blob.arrayBuffer()),bytes);
 await call('rename',{...entry,name:'新名称.bin'});
 const renamed=(await call('list',{filter:'新名称'})).entries[0];
 await call('move',{...renamed,destination:dir.path});
 const moved=(await call('list',dir)).entries[0];
 assert.deepEqual(fs.readFileSync(moved.path),bytes);
 fs.appendFileSync(moved.path,'!');
 await assert.rejects(call('read',moved),/已变化/);
});
test('reject invalid paths, stale transfers and cross-browser writes',async t=>{
 const {call,root,files,client}=fixture(t);
 await assert.rejects(call('list',{},null),/配对/);
 for(const value of ['../','C:','//remote/share','\\\\?\\C:\\file',root+path.sep+'..',root+':stream'])await assert.rejects(call('list',{path:value}));
 for(const name of ['..','a/b','con.txt','a:b','file.'])await assert.rejects(call('mkdir',{name}));
 await assert.rejects(call('trash',{path:path.parse(root).root,confirmed:true}),/磁盘/);
 const upload=await call('create',{name:'idle',size:1});
 await assert.rejects(call('finish',upload,crypto.randomUUID()),/结束/);
 await assert.rejects(call('finish',upload),/未完成/);
 files.close(client);assert.deepEqual(fs.readdirSync(root),[]);
 const empty=await call('create',{name:'busy',size:0});
 fs.writeFileSync(path.join(root,'busy'),'keep');
 await assert.rejects(call('finish',empty),/同名/);
 assert.equal(fs.readFileSync(path.join(root,'busy'),'utf8'),'keep');
 assert.equal(fs.readdirSync(root).length,1);
});
test('permanent deletion requires failed recycle and fresh one-use same-browser confirmation',async t=>{
 const {call,root}=fixture(t);
 for(const name of ['one','two'])fs.writeFileSync(path.join(root,name),'keep');
 const [one,two]=(await call('list')).entries;
 await assert.rejects(call('trash',one),/确认/);
 await assert.rejects(call('permanent',{...one,confirmed:true}),/确认/);
 const failed=await call('trash',{...one,confirmed:true});
 assert.equal(failed.recycled,false);assert(fs.existsSync(one.path));
 const request={...one,confirmed:true,token:failed.token};
 await assert.rejects(call('permanent',request,crypto.randomUUID()),/确认/);
 await assert.rejects(call('permanent',{...request,...two}),/确认/);
 await assert.rejects(call('permanent',{...request,confirmed:false}),/确认/);
 await call('permanent',request);
 assert(!fs.existsSync(one.path));assert(fs.existsSync(two.path));
 await assert.rejects(call('permanent',{...request,...two}),/确认/);
 const again=await call('trash',{...two,confirmed:true});
 fs.appendFileSync(two.path,'!');
 await assert.rejects(call('permanent',{...two,token:again.token,confirmed:true}),/已变化/);
 assert(fs.existsSync(two.path));
});
test('successful recycle never authorizes permanent deletion, disconnected host cannot initiate it',async t=>{
 let offline=false;
 const {call}=fixture(t,async()=>{if(offline)throw Error('offline');return {recycled:true};});
 await call('mkdir',{name:'folder'});
 const row=(await call('list')).entries[0],confirm={...row,confirmed:true};
 assert.deepEqual(await call('trash',confirm),{recycled:true});
 offline=true;
 await assert.rejects(call('trash',confirm),/offline/);
 await assert.rejects(call('permanent',confirm),/确认/);
});
