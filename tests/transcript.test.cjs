const {test}=require('node:test'),assert=require('node:assert/strict'),{buildSync}=require('esbuild'),vm=require('node:vm'),path=require('node:path');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
function load(){const m={exports:{}};vm.runInNewContext(buildSync({entryPoints:[path.resolve(__dirname,'../src/Transcript.jsx')],bundle:true,platform:'node',format:'cjs',write:false,external:['react','react-dom']}).outputFiles[0].text,{module:m,exports:m.exports,require,URL,console});return m.exports;}
const items=[
 {id:'u',type:'userMessage',turnId:'T',content:[{type:'text',text:'请修复页面'}]},
 {id:'r',type:'reasoning',turnId:'T',summary:['检查代码']},
 {id:'c',type:'agentMessage',turnId:'T',phase:'commentary',text:'正在运行测试'},
 {id:'tool',type:'commandExecution',turnId:'T',command:'npm test',status:'completed'},
 {id:'final',type:'agentMessage',turnId:'T',phase:'final_answer',text:'页面已修复'}
];
const render=(Transcript,items,activeTurn=null)=>renderToStaticMarkup(React.createElement(Transcript,{items,activeTurn}));
test('a whole process starts collapsed, showing only the latest action during execution',()=>{
 const {default:Transcript}=load();
 const completed=render(Transcript,items);
 assert.match(completed,/aria-expanded="false"/);assert.match(completed,/处理过程/);
 assert.match(completed,/3 项/);assert.doesNotMatch(completed,/npm test|正在运行测试|检查代码/);
 assert(completed.indexOf('请修复页面')<completed.indexOf('class="turn-process"'));
 assert(completed.indexOf('页面已修复')>completed.indexOf('class="turn-process"'));
 const active=render(Transcript,items.slice(0,-1),'T');
 assert.match(active,/aria-expanded="false"/);assert.match(active,/执行命令 npm test/);
 assert.match(active,/正在运行测试/);
 assert.doesNotMatch(active,/command-card|思考过程|class="working"/);
 const next=render(Transcript,[...items.slice(0,-1),{id:'call',type:'mcpToolCall',tool:'lookup',turnId:'T',progressMessage:'查询文档'}],'T');
 assert.match(next,/调用 lookup · 查询文档/);assert.doesNotMatch(next,/npm test/);
 assert.equal((next.match(/class="process-toggle"/g)||[]).length,1);
 assert.match(render(Transcript,[],'T'),/class="working"/);
});
test('progress messages stay fully visible while running and fold only when their turn ends',()=>{
 const {default:Transcript}=load();
 const first={...items[2],text:'正在核对 **发布清单**，然后执行测试。'};
 const second={...items[2],id:'second',text:'第一批测试已通过。'};
 const data=[items[0],first,items[3],second];
 const active=render(Transcript,data,'T');
 for(const text of ['正在核对','第一批测试已通过'])assert.equal(active.split(text).length,2);
 assert.match(active,/<strong>发布清单<\/strong>/);
 assert.match(active,/1 项/);assert.equal(active.split('class="process-toggle"').length,2);
 assert.doesNotMatch(active,/command-card/);
 const only=render(Transcript,[first],'T');
 assert.match(only,/正在核对/);assert.doesNotMatch(only,/process-toggle/);
 const question={...items[2],id:'q',questions:[{question:'请确认选项'}],text:'请确认'};
 const split=render(Transcript,[first,question,second,items[3]],'T');
 assert.match(split,/正在核对/);assert.match(split,/第一批测试已通过/);assert.match(split,/请确认选项/);
 for(const activeTurn of [null,'next']){
  const done=render(Transcript,[...data,items[4]],activeTurn);
  assert.doesNotMatch(done,/正在核对|第一批测试已通过/);assert.match(done,/3 项/);assert.match(done,/页面已修复/);
 }
});
test('grouping preserves message order, turn boundaries, ordinary user messages and interactive questions',()=>{
 const {groupTranscript}=load();const data=[
  items[1],{id:'received',type:'userMessage',turnId:'T',content:[]},items[2],
  {id:'sent',type:'mcpToolCall',turnId:'T',tool:'send_message_to_thread',arguments:{threadId:'B',prompt:'请检查'}},
  {id:'question',type:'agentMessage',turnId:'T',phase:'commentary',questions:[{title:'请选择'}]},
  {id:'old-final',type:'agentMessage',turnId:'T',text:'旧历史的最终回复'},
  {id:'next',type:'reasoning',turnId:'next-turn',summary:[]},
  {id:'without-turn',type:'commandExecution',command:'echo unknown'}
 ];
 const groups=groupTranscript(data);
 assert.deepEqual(JSON.parse(JSON.stringify(groups.map(g=>g.items?g.items.map(i=>i.id):g.item.id))),[['r'],'received',['c','sent'],'question','old-final',['next'],'without-turn']);
});
test('sent and received cross-chat messages share the collapsible process without hiding ordinary user text',()=>{
 const {groupTranscript,default:Transcript}=load();
 const text='<codex_delegation><source_thread_id>B</source_thread_id><input>检查完成</input></codex_delegation>';
 const data=[items[0],
  {id:'receive',type:'userMessage',turnId:'T',content:[{type:'inputText',text}]},
  {id:'send',type:'mcpToolCall',turnId:'T',tool:'send_message_to_thread',arguments:{threadId:'B',prompt:'请继续核对'},status:'completed'},
  items[3],items[4],
  {id:'example',type:'userMessage',turnId:'other',content:[{type:'text',text:'示例：\n```xml\n'+text+'\n```'}]}
 ];
 assert.deepEqual(JSON.parse(JSON.stringify(groupTranscript(data).map(g=>g.items?g.items.map(i=>i.id):g.item.id))),['u',['receive','send','tool'],'final','example']);
 const html=renderToStaticMarkup(React.createElement(Transcript,{items:data,activeTurn:null,threadId:'A',onOpenThread:()=>{}}));
 const start=html.indexOf('class="turn-process"');
 assert.match(html,/3 项/);assert.doesNotMatch(html.slice(start,html.indexOf('页面已修复')),/检查完成|请继续核对/);
 assert.match(html,/示例：[\s\S]*检查完成/);
 assert(html.indexOf('请修复页面')<start);assert(html.indexOf('页面已修复')>start);
});
test('viewed screenshots remain visible with the user and final answer images',()=>{
 const {groupTranscript,default:Transcript}=load();
 const data=[
  {id:'user-image',type:'userMessage',turnId:'T',content:[{type:'text',text:'请检查页面'},{type:'localImage',path:'D:/input.png'}]},
  items[3],{id:'debug-image',type:'imageView',turnId:'T',path:'D:/debug-screenshot.png'},
  {id:'final-image',type:'agentMessage',turnId:'T',phase:'final_answer',text:'最终结果\n![交付截图](D:/final.png)'}
 ];
 const groups=groupTranscript(data);
 assert.deepEqual(JSON.parse(JSON.stringify(groups.map(g=>g.items?g.items.map(i=>i.id):g.item.id))),['user-image',['tool','debug-image'],'final-image']);
 const html=renderToStaticMarkup(React.createElement(Transcript,{items:data,activeTurn:null}));
 assert.match(html,/aria-expanded="false"/);
 assert(html.indexOf('查看的图片')>html.indexOf('</button>',html.indexOf('class="process-toggle"')));
 assert(html.indexOf('附加图片')<html.indexOf('class="turn-process"'));
 assert(html.indexOf('交付截图')>html.indexOf('查看的图片'));
});

test('one row spans image progress and inline tool images, without disclosing other tool output',()=>{
 const {default:Transcript}=load();
 const image={type:'image',data:'AAAA',mimeType:'image/png'};
 const generating={type:'imageGeneration',turnId:'T',id:'gen',status:'inProgress'};
 const visualOnly=render(Transcript,[generating],'T');
 assert.match(visualOnly,/正在生成/);assert.doesNotMatch(visualOnly,/process-toggle|class="working"/);
 const mixed=[items[3],generating,
  {type:'mcpToolCall',id:'shot',turnId:'T',tool:'screenshot',result:{content:[image,{type:'text',text:'诊断输出'}]}},
  {type:'dynamicToolCall',id:'nested',turnId:'T',contentItems:[{type:'text',text:JSON.stringify({content:[image]})}]},
  {type:'commandExecution',id:'err',turnId:'T',command:'pwsh -Command check.ps1',status:'failed'}];
 const html=render(Transcript,mixed,'T');
 assert.equal((html.match(/class="process-toggle"/g)||[]).length,1);
 assert.equal((html.match(/alt="工具返回图片"/g)||[]).length,2);
 assert.match(html,/执行命令 check.ps1/);assert.match(html,/含失败记录/);
 assert.match(html,/正在生成/);assert.doesNotMatch(html,/诊断输出|npm test|pwsh -Command/);
 const done=render(Transcript,[{...generating,status:'completed',result:'AAAA'}]);
 assert.match(done,/alt="生成的图片"/);
});

test('edit only the first saved prompt of an idle turn, and keep broken previews out of file downloads',()=>{
 const {default:Transcript}=load();
 const entries=[items[0],{...items[0],id:'steer'},{...items[0],id:'pending',turnId:'U',optimistic:true}];
 const html=activeTurn=>renderToStaticMarkup(React.createElement(Transcript,{items:entries,activeTurn,onEdit(){}}));
 assert.equal(html(null).match(/class="edit-user"/g).length,1);
 assert.doesNotMatch(html('T'),/class="edit-user"/);
 const tool={id:'m',turnId:'T',type:'mcpToolCall',server:'node_repl',tool:'js',result:{content:[{type:'text',text:'{"content":[{"type":"image","data":"bad…555 chars truncated…'}]}};
 assert.match(render(Transcript,[{...tool,originalImageCount:0}]),/图片记录已截断/);
 const recovered=render(Transcript,[{...tool,originalImageCount:2}]);
 assert.equal(recovered.match(/查看工具返回图片/g).length,2);
 assert.doesNotMatch(recovered,/data:image|truncated/);
});
