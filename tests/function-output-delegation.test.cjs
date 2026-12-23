const {test}=require('node:test'),assert=require('node:assert/strict'),{buildSync}=require('esbuild'),vm=require('node:vm'),path=require('node:path');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
function load(file){const m={exports:{}};vm.runInNewContext(buildSync({entryPoints:[path.resolve(__dirname,'../src/'+file)],bundle:true,platform:'node',format:'cjs',write:false,external:['react','react-dom']}).outputFiles[0].text,{module:m,exports:m.exports,require,URL,console,TextDecoder,atob});return m.exports;}
const {default:Item}=load('TranscriptItem.jsx'),{default:Transcript}=load('Transcript.jsx');
const output='<codex_delegation>\n  <source_thread_id>source-A</source_thread_id>\n  <input>请核对 &lt;button&gt; &amp; 返回结果</input>\n</codex_delegation>';
// Shape observed in native thread/items/list, without private message content.
const item={type:'functionCallOutput',id:'received-native',name:'send_message_to_thread',namespace:'codex_app',output,startedAtMs:1000,completedAtMs:1001,turnId:'turn-A'};
const render=(Component,props)=>renderToStaticMarkup(React.createElement(Component,props));
test('native function output delegation displays an incoming message with a source link and readable body',()=>{
 const html=render(Item,{item,threadId:'recipient',threads:[{id:'source-A',name:'发送方聊天'}],onOpenThread:()=>{}});
 assert.match(html,/收到其他会话的消息/);assert.match(html,/发送方聊天/);assert.match(html,/打开来源会话/);assert.match(html,/请核对/);assert.match(html,/复制会话消息/);
 assert.doesNotMatch(html,/codex_delegation|source_thread_id|tool-card|发往其他会话/);
});
test('native output messages fold with intermediate work and keep final replies visible after completion',()=>{
 const items=[item,{id:'done',type:'agentMessage',turnId:item.turnId,phase:'final_answer',text:'完成后的最终回复'}];
 const done=render(Transcript,{items,activeTurn:null,threadId:'recipient'}),running=render(Transcript,{items,activeTurn:item.turnId,threadId:'recipient'});
 for(const html of [done,running]){
  assert.match(html,/aria-expanded="false"/);assert.doesNotMatch(html,/codex_delegation|请核对/);
  assert(html.indexOf('完成后的最终回复')>html.indexOf('</section>'));
 }
 assert.match(done,/处理过程/);assert.match(running,/收到会话消息/);
});
test('unrelated tool output, ordinary replies and quoted envelope examples keep their original rendering',()=>{
 for(const other of [{...item,name:'read_thread'},{...item,namespace:'other_server'},{...item,output:'```xml\n'+output+'\n```'},{...item,output:'普通返回结果'}]){
  const html=render(Item,{item:other});assert.match(html,/tool-card/);assert.doesNotMatch(html,/收到其他会话的消息/);
 }
});
