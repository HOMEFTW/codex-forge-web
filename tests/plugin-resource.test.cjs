const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
test('plugin page is assembled across UTF-8 boundaries and verified before scripts can run',async()=>{
 const {readPluginDocument}=await import('../src/plugin-resource.js');
 const html='<!doctype html><p>中文插件页面</p>'+('x'.repeat(280000)),bytes=Buffer.from(html),sha256=crypto.createHash('sha256').update(bytes).digest('hex');
 const panel={handle:'view',resource:{size:bytes.length,sha256,mime:'text/html'}};
 const chunk=offset=>({size:bytes.length,sha256,mime:'text/html',offset,nextOffset:Math.min(offset+31,bytes.length),data:bytes.subarray(offset,offset+31).toString('base64')});
 let calls=0;const call=async(method,args)=>{assert.equal(method,'plugins');assert.equal(args.handle,'view');calls++;return chunk(args.offset);};
 assert.equal(await readPluginDocument(call,panel),html);assert(calls>1);
 await assert.rejects(readPluginDocument(async(_m,args)=>({...chunk(args.offset),sha256:'changed'}),panel),/变化/);
 const wrong={...panel,resource:{...panel.resource,sha256:'a'.repeat(64)}};
 await assert.rejects(readPluginDocument(async(_m,args)=>({...chunk(args.offset),sha256:wrong.resource.sha256}),wrong),/校验失败/);
 const controller=new AbortController();controller.abort();await assert.rejects(readPluginDocument(call,panel,controller.signal),{name:'AbortError'});
});
