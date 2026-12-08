const MAX_CACHED_THREADS=512;
const cacheKey=runtime=>`forge-web-context-usage-v1:${runtime}`;
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);

export function readContextUsage(storage,runtime) {
 try {
  const entries=JSON.parse(storage.getItem(cacheKey(runtime))||'[]');
  return new Map(Array.isArray(entries)?entries.filter(entry=>Array.isArray(entry)&&typeof entry[0]==='string'&&entry[0]&&object(entry[1])).slice(-MAX_CACHED_THREADS):[]);
 } catch { return new Map(); }
}

export function rememberContextUsage(storage,runtime,current,threadId,usage) {
 if(typeof threadId!=='string'||!threadId||!object(usage))return current;
 const next=new Map(current);next.delete(threadId);next.set(threadId,JSON.parse(JSON.stringify(usage)));
 while(next.size>MAX_CACHED_THREADS)next.delete(next.keys().next().value);
 try { storage.setItem(cacheKey(runtime),JSON.stringify([...next])); } catch {}
 return next;
}

export async function fetchContextUsageSnapshot(call,threadId) {
 try {
  const result=await call('usageSnapshot',{threadId});
  return result?.threadId===threadId&&object(result.tokenUsage)?result.tokenUsage:null;
 } catch { return null; }
}
