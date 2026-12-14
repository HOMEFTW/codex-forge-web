const sourceKinds=['cli','vscode','exec','appServer','unknown'];
export async function loadThreadPage(call,{project=null,query='',archived=false,ancestorThreadId=null},cursor=null) {
 const params={limit:50,sortKey:'updated_at',sortDirection:'desc',archived,searchTerm:query||null,sourceKinds,...ancestorThreadId?{ancestorThreadId,sourceKinds:['subAgentThreadSpawn']}: {}};
 if(!project&&!ancestorThreadId)return call('thread/list',{...params,...(cursor?{cursor}:{})});

 // Desktop history can belong to a directory without an explicit project ID.
 // Keep that history alongside explicit members, including members in worktrees.
 const roots=[...new Set((project?.roots?.length?project.roots.map(root=>root.path):[project?.path||project?.cwd]).filter(Boolean))];
 const filters=ancestorThreadId?[{archived:false},{archived:true}]:[...(project.id?[{projectId:project.id}]:[]),...(roots.length?[{projectId:null,cwd:roots}]:[])];
 const streams=cursor?cursor.streams.map(stream=>({...stream,data:[...stream.data]})):filters.map(filter=>({filter,data:[],cursor:null,done:false}));
 const fill=async stream=>{
  while(!stream.data.length&&!stream.done) {
   const page=await call('thread/list',{...params,...stream.filter,...(stream.cursor?{cursor:stream.cursor}:{})});
   stream.data=(page.data||[]).filter(t=>!project||t.projectId||!t.projectDetached);stream.cursor=page.nextCursor||null;stream.done=!stream.cursor;
  }
 };
 const compare=(a,b)=>(b.updatedAt??0)-(a.updatedAt??0)||b.id.localeCompare(a.id);
 const data=[],seen=new Set();
 // Merge sorted pages rather than concatenating them, so older results from one
 // source cannot appear ahead of a newer result on the other source's next page.
 while(data.length<params.limit) {
  await Promise.all(streams.map(fill));
  const available=streams.filter(stream=>stream.data.length).sort((a,b)=>compare(a.data[0],b.data[0]));
  if(!available.length)break;
  const thread=available[0].data.shift();
  if(!seen.has(thread.id)){seen.add(thread.id);data.push(thread);}
 }
 return {data,nextCursor:streams.some(stream=>stream.data.length||!stream.done)?{streams}:null};
}
