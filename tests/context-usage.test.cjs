'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');

class Storage {
 constructor(){this.values=new Map();}
 getItem(key){return this.values.get(key)??null;}
 setItem(key,value){this.values.set(key,String(value));}
}

test('context usage cache survives app reloads and separates desktop from server runtime',async()=>{
 const {readContextUsage,rememberContextUsage}=await import('../src/context-usage.js');
 const storage=new Storage(),usage={last:{totalTokens:12000},total:{totalTokens:34000},modelContextWindow:258400};
 let cache=readContextUsage(storage,'desktop');assert.equal(cache.size,0);
 cache=rememberContextUsage(storage,'desktop',cache,'thread-a',usage);
 assert.deepEqual(readContextUsage(storage,'desktop').get('thread-a'),usage);
 assert.equal(readContextUsage(storage,'server').size,0);
});

test('usage snapshot reads the host cache with the exact thread id and ignores mismatched or empty snapshots',async()=>{
 const {fetchContextUsageSnapshot}=await import('../src/context-usage.js');
 const usage={last:{totalTokens:12000},modelContextWindow:258400},calls=[];
 const call=async(method,params)=>{calls.push({method,params});return {threadId:'thread-a',tokenUsage:usage};};
 assert.deepEqual(await fetchContextUsageSnapshot(call,'thread-a'),usage);
 assert.deepEqual(calls,[{method:'usageSnapshot',params:{threadId:'thread-a'}}]);
 assert.equal(await fetchContextUsageSnapshot(async()=>({threadId:'other',tokenUsage:usage}),'thread-a'),null);
 assert.equal(await fetchContextUsageSnapshot(async()=>null,'thread-a'),null);
});

test('context usage cache replaces a thread snapshot, stays bounded and isolates runtimes',async()=>{
 const {readContextUsage,rememberContextUsage}=await import('../src/context-usage.js');
 const storage=new Storage();let desktop=readContextUsage(storage,'desktop');
 desktop=rememberContextUsage(storage,'desktop',desktop,'thread-a',{total:{totalTokens:1}});
 desktop=rememberContextUsage(storage,'desktop',desktop,'thread-a',{total:{totalTokens:2}});
 assert.equal(desktop.size,1);assert.equal(readContextUsage(storage,'desktop').get('thread-a').total.totalTokens,2);
 for(let i=0;i<520;i++)desktop=rememberContextUsage(storage,'desktop',desktop,`thread-${i}`,{total:{totalTokens:i}});
 assert.equal(desktop.size,512);assert.equal(desktop.has('thread-a'),false);assert.equal(readContextUsage(storage,'server').size,0);
});
