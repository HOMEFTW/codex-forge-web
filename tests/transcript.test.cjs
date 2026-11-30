const {test}=require('node:test'),assert=require('node:assert/strict'),{buildSync}=require('esbuild'),vm=require('node:vm'),path=require('node:path');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
function load(){const m={exports:{}};vm.runInNewContext(buildSync({entryPoints:[path.resolve(__dirname,'../src/Transcript.jsx')],bundle:true,platform:'node',format:'cjs',write:false,external:['react']}).outputFiles[0].text,{module:m,exports:m.exports,require,URL,console});return m.exports;}
const items=[
 {id:'u',type:'userMessage',turnId:'T',content:[{type:'text',text:'请修复页面'}]},
 {id:'r',type:'reasoning',turnId:'T',summary:['检查代码']},
 {id:'c',type:'agentMessage',turnId:'T',phase:'commentary',text:'正在运行测试'},
 {id:'tool',type:'commandExecution',turnId:'T',command:'npm test',status:'completed'},
 {id:'final',type:'agentMessage',turnId:'T',phase:'final_answer',text:'页面已修复'}
];
test('completed turn hides intermediate work in a closed group and retains the prompt and final answer outside',()=>{
 const {default:Transcript}=load();const html=renderToStaticMarkup(React.createElement(Transcript,{items,activeTurn:null}));
 assert.match(html,/<details class="turn-process"/);assert.doesNotMatch(html,/<details class="turn-process"[^>]* open/);
 assert(html.indexOf('请修复页面')<html.indexOf('class="turn-process"'));
 assert(html.indexOf('页面已修复')>html.lastIndexOf('</details>'));
 assert.match(html,/3 项/);assert.match(html,/正在运行测试/);assert.match(html,/npm test/);
 const active=renderToStaticMarkup(React.createElement(Transcript,{items,activeTurn:'T'}));assert.match(active,/<details class="turn-process" open/);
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
 const start=html.indexOf('class="turn-process"'),end=html.lastIndexOf('</details>');
 for(const label of ['收到其他会话的消息','发往其他会话的消息','打开来源会话','打开目标会话'])assert(html.indexOf(label)>start&&html.indexOf(label)<end,label);
 assert.doesNotMatch(html,/<details class="turn-process"[^>]* open/);
 assert(html.indexOf('请修复页面')<start);assert(html.indexOf('页面已修复')>end);
 const active=renderToStaticMarkup(React.createElement(Transcript,{items:data,activeTurn:'T'}));assert.match(active,/<details class="turn-process" open/);
});
test('debug imageView screenshots fold with the tool process while user and final-answer images stay visible',()=>{
 const {groupTranscript,default:Transcript}=load();
 const data=[
  {id:'user-image',type:'userMessage',turnId:'T',content:[{type:'text',text:'请检查页面'},{type:'localImage',path:'D:/input.png'}]},
  items[3],{id:'debug-image',type:'imageView',turnId:'T',path:'D:/debug-screenshot.png'},
  {id:'final-image',type:'agentMessage',turnId:'T',phase:'final_answer',text:'最终结果\n![交付截图](D:/final.png)'}
 ];
 const groups=groupTranscript(data);
 assert.deepEqual(JSON.parse(JSON.stringify(groups.map(g=>g.items?g.items.map(i=>i.id):g.item.id))),['user-image',['tool','debug-image'],'final-image']);
 const html=renderToStaticMarkup(React.createElement(Transcript,{items:data,activeTurn:null}));
 assert.doesNotMatch(html,/<details class="turn-process"[^>]* open/);
 assert(html.indexOf('查看的图片')>html.indexOf('class="turn-process"'));
 assert(html.indexOf('查看的图片')<html.lastIndexOf('</details>'));
 assert(html.indexOf('附加图片')<html.indexOf('class="turn-process"'));
 assert(html.indexOf('交付截图')>html.lastIndexOf('</details>'));
});
