const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {readAttachment}=require('../plugin/attachments.cjs');
test('native visualization and generated image references are authorized without treating fileId as a path',()=>{
 const {references}=require('../plugin/attachments.cjs');
 assert.deepEqual(references({type:'agentMessage',text:'\uE200visualize\uE202{"path":"D:/Code/chart.html"}\uE201'}),['D:/Code/chart.html']);
 assert.deepEqual(references({type:'agentMessage',text:'\uE200visualize\uE202D:/Code/chart.html\uE201'}),['D:/Code/chart.html']);
 assert.deepEqual(references({type:'agentMessage',text:'\uE200visualize\uE202{"path":"D:/Code/secret.json"}\uE201'}),[]);
 assert.deepEqual(references({type:'imageGeneration',savedPath:'D:/Code/image.png',fileId:'file-private'}),['D:/Code/image.png']);
 assert.deepEqual(references({type:'imageGeneration',fileId:'D:/Code/private.png'}),[]);
});
test('attachments require a native message reference and transfer exact bytes in bounded chunks',async t=>{
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'forge-web-attachment-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'result.txt'),bytes=Buffer.alloc(300000,123);fs.writeFileSync(file,bytes);
 const forge={request:async()=>({data:[{item:{id:'item',type:'agentMessage',text:`[成果](<${file}>)`}}]})};
 const params={threadId:'thread',turnId:'turn',itemId:'item',reference:file};
 const first=await readAttachment(forge,params),second=await readAttachment(forge,{...params,offset:first.nextOffset});
 assert.equal(first.nextOffset,256*1024);assert.deepEqual(Buffer.concat([Buffer.from(first.data,'base64'),Buffer.from(second.data,'base64')]),bytes);
 await assert.rejects(readAttachment(forge,{...params,reference:path.join(root,'secret')}),/未被/);
 await assert.rejects(readAttachment(forge,{...params,offset:-1}),/无效/);
});

test('only the exact path from a native file citation is downloadable',async t=>{
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'forge-cite-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'图纸 01.pdf');fs.writeFileSync(file,'test');
 const item={id:'a',type:'agentMessage',text:':codex-file-citation{path='+JSON.stringify(file)+' purpose="source"}'};
 const forge={request:async()=>({data:[{item}]})};
 const args={threadId:'t',turnId:'r',itemId:'a',reference:file};
 assert.equal((await readAttachment(forge,args)).name,'图纸 01.pdf');
 await assert.rejects(readAttachment(forge,{...args,reference:file+'x'}),/未被/);
});
