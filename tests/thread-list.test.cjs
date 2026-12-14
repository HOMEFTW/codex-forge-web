const {test}=require('node:test'),assert=require('node:assert/strict');

function nativeList(threads) {
 const calls=[];
 const call=async(method,params)=>{
  assert.equal(method,'thread/list');calls.push(params);
  const matching=threads.filter(t=>
   (!Object.hasOwn(params,'projectId')||(t.projectId??null)===params.projectId)&&
   (!params.cwd||(Array.isArray(params.cwd)?params.cwd:[params.cwd]).includes(t.cwd))&&
   !!t.archived===params.archived&&(!params.searchTerm||t.name.includes(params.searchTerm))
  ).sort((a,b)=>b.updatedAt-a.updatedAt||b.id.localeCompare(a.id));
  const offset=Number(params.cursor||0),data=matching.slice(offset,offset+params.limit);
  return {data,nextCursor:offset+data.length<matching.length?String(offset+data.length):null};
 };
 return {call,calls};
}
const project={id:'project-a',roots:[{path:'D:\\Code'},{path:'D:\\Second'}]};

test('project list includes directory history and explicit members without mixing other projects',async()=>{
 const {loadThreadPage}=await import('../src/thread-list.js');
 const f=nativeList([
  {id:'removed',projectDetached:true,projectId:null,cwd:'D:\\Code',updatedAt:7},
  {id:'legacy',cwd:'D:\\Code',updatedAt:5},
  {id:'explicit',projectId:'project-a',cwd:'D:\\Worktree',updatedAt:4},
  {id:'second-root',cwd:'D:\\Second',updatedAt:3},
  {id:'other-project',projectId:'project-b',cwd:'D:\\Code',updatedAt:6},
  {id:'subdirectory',cwd:'D:\\Code\\Unrelated',updatedAt:7},
  {id:'elsewhere',cwd:'D:\\Other',updatedAt:8}
 ]);
 const result=await loadThreadPage(f.call,{project});
 assert.deepEqual(result.data.map(t=>t.id),['legacy','explicit','second-root']);
 assert.equal(result.nextCursor,null);
 assert((await loadThreadPage(f.call,{})).data.some(t=>t.id==='removed'));
});

test('combined project pagination keeps every chat in update order across both result streams',async()=>{
 const {loadThreadPage}=await import('../src/thread-list.js');
 const threads=Array.from({length:231},(_,i)=>({id:`thread-${i}`,cwd:'D:\\Code',projectId:i%3===0?'project-a':null,updatedAt:1000-i}));
 const f=nativeList(threads),ids=[];let cursor=null,pages=0;
 do {
  const saved=JSON.stringify(cursor),page=await loadThreadPage(f.call,{project},cursor);
  assert.equal(JSON.stringify(cursor),saved,'pagination must not mutate a cursor held by another request');
  assert(page.data.length>0&&page.data.length<=50);
  ids.push(...page.data.map(t=>t.id));cursor=page.nextCursor;pages++;
 } while(cursor&&pages<10);
 assert.equal(cursor,null);assert.equal(pages,5);
 assert.deepEqual(ids,threads.map(t=>t.id));assert.equal(new Set(ids).size,231);
 assert(f.calls.every(p=>p.limit<=100&&p.sortKey==='updated_at'&&p.sortDirection==='desc'));
});

test('project history respects search and archive filters, and all-projects stays unfiltered',async()=>{
 const {loadThreadPage}=await import('../src/thread-list.js');
 const f=nativeList([
  {id:'legacy',name:'needle old',cwd:'D:\\Second',archived:true,updatedAt:5},
  {id:'explicit',name:'needle new',projectId:'project-a',cwd:'D:\\Worktree',archived:true,updatedAt:4},
  {id:'wrong-search',name:'other',cwd:'D:\\Code',archived:true,updatedAt:3},
  {id:'wrong-archive',name:'needle recent',cwd:'D:\\Code',updatedAt:2},
  {id:'other-project',name:'needle elsewhere',projectId:'project-b',cwd:'D:\\Other',archived:true,updatedAt:1}
 ]);
 const options={project,query:'needle',archived:true};
 assert.deepEqual((await loadThreadPage(f.call,options)).data.map(t=>t.id),['legacy','explicit']);
 assert(f.calls.every(p=>p.archived===true&&p.searchTerm==='needle'));
 const all=await loadThreadPage(f.call,{...options,project:null});
 assert.deepEqual(all.data.map(t=>t.id),['legacy','explicit','other-project']);
 assert(!Object.hasOwn(f.calls.at(-1),'projectId'));assert(!Object.hasOwn(f.calls.at(-1),'cwd'));
});

test('recent and project lists only request interactive sources',async()=>{
 const {loadThreadPage}=await import('../src/thread-list.js');const f=nativeList([]);
 await loadThreadPage(f.call,{});await loadThreadPage(f.call,{project});
 for(const params of f.calls)assert.deepEqual(params.sourceKinds,['cli','vscode','exec','appServer','unknown']);
});

test('descendants merge archived and current agent pages without project filters',async()=>{
 const {loadThreadPage}=await import('../src/thread-list.js');const calls=[];
 const result=await loadThreadPage(async(_method,p)=>{calls.push(p);return {data:[{id:p.archived?'old-child':'live-child',updatedAt:p.archived?1:2}]};},{ancestorThreadId:'A'});
 assert.deepEqual(result.data.map(t=>t.id),['live-child','old-child']);assert.equal(result.nextCursor,null);
 assert.equal(calls.length,2);assert(calls.some(p=>p.archived));assert(calls.some(p=>!p.archived));
 for(const p of calls){assert.equal(p.ancestorThreadId,'A');assert.deepEqual(p.sourceKinds,['subAgentThreadSpawn']);assert(!('projectId'in p));}
});

test('removals stay out of directory matches even across empty pages while explicit membership wins',async()=>{
 const {loadThreadPage}=await import('../src/thread-list.js');
 const f=nativeList([
  ...Array.from({length:52},(_,i)=>({id:'removed-'+i,cwd:'D:\\Code',projectDetached:true,updatedAt:200-i})),
  {id:'kept',cwd:'D:\\Code',updatedAt:20},
  {id:'reassigned',cwd:'D:\\Code',projectId:project.id,projectDetached:true,updatedAt:10}
 ]);
 const page=await loadThreadPage(f.call,{project});
 assert.deepEqual(page.data.map(t=>t.id),['kept','reassigned']);
 assert.equal(page.nextCursor,null);
});
