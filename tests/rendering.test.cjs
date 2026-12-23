const {test}=require('node:test'),assert=require('node:assert/strict'),{buildSync}=require('esbuild'),vm=require('node:vm'),path=require('node:path');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
function load(file){const m={exports:{}};vm.runInNewContext(buildSync({entryPoints:[path.resolve(__dirname,'../src/'+file)],bundle:true,platform:'node',format:'cjs',write:false,external:['react','react-dom']}).outputFiles[0].text,{module:m,exports:m.exports,require,URL,console,TextDecoder,atob});return m.exports;}
const {default:Item,FileChanges,DataView,SearchResults}=load('TranscriptItem.jsx');
const {default:RichText}=load('RichText.jsx');
const render=(Component,props)=>renderToStaticMarkup(React.createElement(Component,props));

test('received delegation and outgoing MCP prompts show readable conversation messages without opening tool details',()=>{
 const encoded='<codex_delegation><source_thread_id>source-A</source_thread_id><input>请核对 &lt;button&gt; &amp; 返回结果</input></codex_delegation>';
 const incoming=render(Item,{threadId:'target-B',threads:[{id:'source-A',name:'发送方聊天'}],item:{id:'incoming',type:'userMessage',content:[{type:'inputText',text:encoded}]},onOpenThread:()=>{}});
 assert.match(incoming,/收到其他会话的消息/);assert.match(incoming,/请核对/);assert.match(incoming,/打开来源会话/);assert.match(incoming,/发送方聊天/);assert.match(incoming,/本会话/);assert.doesNotMatch(incoming,/<codex_delegation>|<button> & 返回|发往其他会话/);
 const outgoing=render(Item,{threadId:'source-A',threads:[{id:'target-B',name:'接收方聊天'}],item:{id:'outgoing',type:'mcpToolCall',tool:'send_message_to_thread',arguments:JSON.stringify({threadId:'target-B',prompt:'请完成网页联调'}),outputDeferred:true,status:'completed'},onOpenThread:()=>{}});
 assert.match(outgoing,/发往其他会话的消息/);assert.match(outgoing,/请完成网页联调/);assert.match(outgoing,/打开目标会话/);assert.doesNotMatch(outgoing,/读取完整结果/);
 assert.match(outgoing,/接收方聊天/);assert.match(outgoing,/本会话/);
});

test('a message addressed to the viewed conversation never renders as sent to another conversation',()=>{
 const html=render(Item,{threadId:'target',item:{id:'delivered',type:'mcpToolCall',tool:'send_message_to_thread',arguments:{threadId:'target',prompt:'请核对结果'},status:'completed'},onOpenThread:()=>{}});
 assert.match(html,/收到其他会话的消息/);assert.match(html,/本会话/);assert.doesNotMatch(html,/发往其他会话|打开目标会话|打开来源会话/);
});

test('empty reasoning shows a working placeholder only while that item is still running',()=>{
 const item={id:'reasoning',type:'reasoning',summary:[],content:[]};
 assert.doesNotMatch(render(Item,{item}),/正在思考/);
 assert.match(render(Item,{item,streaming:true}),/正在思考/);
 assert.doesNotMatch(render(Item,{item:{...item,completedAtMs:1234},streaming:true}),/正在思考/);
 assert.doesNotMatch(render(Item,{item:{...item,status:'completed'},streaming:true}),/正在思考/);
 assert.match(render(Item,{item:{...item,summary:['已核对结果。']}}),/已核对结果/);
});

test('file changes and turn diffs are collapsed until the reader expands them',()=>{
 const html=render(Item,{item:{id:'change',type:'fileChange',status:'completed',changes:[{path:'test.js',kind:'add',diff:'const value = 1;'}]}});
 assert.match(html,/^<details class="module-card change-card"/);assert.doesNotMatch(html,/<details[^>]*\sopen(?:=|\s|>)/);
 assert.match(html,/修改了 1 个文件/);assert.match(html,/test.js/);
 const turnDiff=render(Item,{item:{id:'diff',type:'turnDiff',diff:'@@ -1 +1 @@\n-old\n+new'}});
 assert.match(turnDiff,/^<details class="module-card change-card"/);assert.doesNotMatch(turnDiff,/<details[^>]*\sopen(?:=|\s|>)/);
});

test('heartbeat notifications display their message without exposing control XML',()=>{
 const text='Markdown 存档已验证非空。\n\n<heartbeat>\n<automation_id>ai</automation_id>\n<decision>NOTIFY</decision>\n<message>11 月 28 日 AI 日报已存档：**新模型**已发布。</message>\n</heartbeat>';
 const html=render(Item,{item:{id:'heartbeat',type:'agentMessage',text}});
 assert.match(html,/Markdown 存档已验证非空/);assert.doesNotMatch(html,/11 月 28 日 AI 日报已存档/);
 assert.doesNotMatch(html,/&lt;heartbeat&gt;|automation_id|&lt;decision&gt;|&lt;message&gt;/);
});

test('heartbeat examples, malformed envelopes and ordinary user text remain visible',()=>{
 const envelope='<heartbeat><automation_id>ai</automation_id><decision>NOTIFY</decision><message>示例</message></heartbeat>';
 const fenced=render(Item,{item:{id:'example',type:'agentMessage',text:'```xml\n'+envelope+'\n```'}});
 assert.match(fenced,/heartbeat/);assert.match(fenced,/automation_id/);
 assert.match(render(Item,{item:{id:'incomplete',type:'agentMessage',text:'<heartbeat>\n保留尚未完成的消息'}}),/保留尚未完成的消息/);
 assert.match(render(Item,{item:{id:'user',type:'userMessage',content:[{type:'text',text:envelope}]}}),/automation_id/);
});

test('display and copy use the same heartbeat message while preserving examples and escaping markup',async()=>{
 const {assistantText}=await import('../src/assistant-text.js');
 const notification='<heartbeat><automation_id>ai</automation_id><decision>NOTIFY</decision><message>更新内容\n\n<script>alert(1)</script></message></heartbeat>';
 const example='```xml\n'+notification+'\n```';
 assert.equal(assistantText(example),example);
 assert.equal(assistantText('前文\n\n'+notification+'\n后文'),'前文\n\n后文');
 const html=render(Item,{item:{id:'safe',type:'agentMessage',text:notification}});
 assert.match(html,/更新内容/);assert.doesNotMatch(html,/<script>/);
 const malformed=notification.replace('<decision>NOTIFY','<decision>UNKNOWN');
 assert.equal(assistantText(malformed),malformed);
});

test('heartbeat projection handles CDATA, quiet decisions and partial streamed control blocks',async()=>{
 const {assistantText}=await import('../src/assistant-text.js');
 const notify='<heartbeat><decision>NOTIFY</decision><message><![CDATA[**更新**已完成。]]></message></heartbeat>';
 assert.equal(assistantText(notify),'**更新**已完成。');
 assert.match(render(Item,{item:{id:'cdata',type:'agentMessage',text:notify}}),/<strong>更新<\/strong>/);
 const quiet='<heartbeat><decision>DONT_NOTIFY</decision><message>未发现新内容</message></heartbeat>';
 assert.equal(assistantText(quiet),'');
 assert.equal(render(Item,{item:{id:'quiet',type:'agentMessage',text:quiet}}),'');
 assert.equal(assistantText('已有正文\n'+quiet),'已有正文');
 assert.equal(assistantText('DONT_NOTIFY'),'DONT_NOTIFY','plain text without heartbeat context is preserved');
 assert.equal(assistantText('正文\n<heart',{streaming:true}),'正文');
 assert.equal(assistantText('正文\n<heartbeat>\n<decision>NOT',{streaming:true}),'正文');
 assert.equal(assistantText(notify+'\n'+quiet),'','the last complete decision wins');
});

test('native conversation items render semantic cards, preserve values and never execute returned markup',()=>{
 const command=render(Item,{item:{id:'c',type:'commandExecution',command:'npm test',cwd:'D:\\Code',status:'completed',exitCode:0,durationMs:1234,aggregatedOutput:'16 tests passed'}});
 assert.match(command,/npm test/);assert.match(command,/16 tests passed/);assert.match(command,/1.2 秒/);assert.match(command,/退出码 0/);
 const mcp=render(Item,{item:{id:'m',type:'mcpToolCall',tool:'lookup',server:'docs',status:'completed',arguments:{enabled:false,count:0},result:{content:[{type:'text',text:'**结果** <script>danger()</script>'}],structuredContent:{records:[{name:'a',enabled:false,count:0}]}},mcpAppUi:{resourceUri:'ui://docs/view'}}});
 assert.match(mcp,/strong>结果/);assert.match(mcp,/false/);assert.match(mcp,/>0</);assert.match(mcp,/本机 Codex/);assert.doesNotMatch(mcp,/<script>/);
 assert.match(render(Item,{item:{id:'p',type:'plan',text:'## 部署步骤\n- 验证'}}),/h2>部署步骤/);
 assert.match(render(Item,{item:{id:'p',type:'plan',text:'- [x] 完成\n- [ ] 等待'}}),/type="checkbox" disabled[^>]*checked/);
 assert.match(render(Item,{item:{id:'g',type:'imageGeneration',fileId:'file-private',status:'completed'}}),/附件库/);
 assert.doesNotMatch(render(Item,{item:{id:'g',type:'imageGeneration',fileId:'file-private',status:'completed'}}),/src=/);
 assert.match(render(Item,{item:{id:'s',type:'subAgentActivity',agentPath:'/root/check',agentThreadId:'child',kind:'completed'},onOpenThread(){}}),/查看会话/);
 assert.match(render(DataView,{value:[{enabled:false,count:0}]}),/<table/);
});

test('diff cards retain hunk line numbers, distinguish metadata and show add/remove counts',async()=>{
 const {diffLines}=await import('../src/render-data.js');
 const diff='--- a/app.js\n+++ b/app.js\n@@ -4,2 +4,3 @@\n keep\n-old\n+new\n+added';
 const lines=diffLines(diff);assert.equal(lines[0].kind,'meta');assert.equal(lines[3].old,4);assert.equal(lines[3].next,4);assert.equal(lines[4].old,5);assert.equal(lines[5].next,5);assert.equal(lines[6].next,6);
 const html=render(FileChanges,{changes:[{path:'app.js',kind:{type:'update'},diff}]});assert.match(html,/\+2/);assert.match(html,/−1/);assert.match(html,/diff-add/);assert.match(html,/diff-remove/);
});

test('native added and deleted files render raw content with correct counts and line numbers',async()=>{
 const {diffLines}=await import('../src/render-data.js');
 const content='first\n\n+literal\n--- literal\n';
 const added=diffLines(content,'add');
 assert.equal(added.length,4);assert(added.every(line=>line.kind==='add'));
 assert.deepEqual(added.map(line=>line.next),[1,2,3,4]);assert.equal(added[2].text,'++literal');
 const removed=diffLines(content,'delete');assert(removed.every(line=>line.kind==='remove'));assert.equal(removed[3].old,4);
 assert.deepEqual(diffLines('','add'),[]);assert.equal(diffLines('\n','add').length,1);
 const html=render(FileChanges,{changes:[{path:'new.txt',kind:{type:'add'},diff:content}]});
 assert.match(html,/\+4/);assert.equal((html.match(/class="diff-add"/g)||[]).length,4);
 const deleted=render(FileChanges,{changes:[{path:'old.txt',kind:{type:'delete'},diff:content}]});assert.match(deleted,/−4/);assert.match(deleted,/diff-remove/);
});

test('message parsing respects fenced examples, supports native directives, and waits for complete previews',async()=>{
 const {messageBlocks}=await import('../src/render-data.js');
 const blocks=messageBlocks('Before\n```text\n::browser-complete{title="Example"}\n```\n::browser-complete{title="Done"}\n\uE200visualize\uE202{"path":"D:/Code/chart.html","title":"Chart"}\uE201\n```html\n<button>Loading');
 assert.equal(blocks[1].type,'code');assert.match(blocks[1].text,/browser-complete/);assert.equal(blocks[2].type,'directive');assert.equal(blocks[3].path,'D:/Code/chart.html');assert.equal(blocks[4].complete,false);
 assert.match(render(RichText,{text:'::browser-complete{title="已完成网页操作"}'}),/module-notice/);
 assert.doesNotMatch(render(RichText,{text:'```html\n<script>alert(1)</script>'}),/<iframe|<script>/);
 assert.match(render(RichText,{text:'```mermaid\nflowchart LR\nA-->B\n```'}),/sandbox="allow-scripts"/);
 assert.doesNotMatch(render(RichText,{text:'```mermaid\nflowchart LR\nA-->B\n```'}),/allow-same-origin/);
 assert.deepEqual(messageBlocks('说明\n![图](<D:/Code/with space/image.png>)\n结论').map(x=>x.type),['markdown','media','markdown']);
 assert.equal(messageBlocks('\uE200visualize\uE202{"path":"D:/Code/chart.html","type":"inline"}\uE201')[0].type,'visualization');
});

test('search cards normalize actual grouped results and reject executable links',async()=>{
 const {searchResults}=await import('../src/render-data.js');
 const rows=searchResults([{search_result_groups:[{entries:[{type:'search_result',url:'https://example.com/a',title:'文档',snippet:'说明'},{url:'javascript:alert(1)',title:'bad'}]}]},{url:'https://example.com/a',title:'duplicate'},{url:'https://example.com/deleted',deleted:true}]);
 assert.equal(rows.length,1);const html=render(SearchResults,{results:rows});assert.match(html,/noopener noreferrer/);assert.match(html,/example.com/);assert.doesNotMatch(html,/javascript:/);
 assert.equal(searchResults([{url:'https://[invalid',title:'bad'}]).length,0);
 assert.doesNotThrow(()=>render(SearchResults,{results:[{url:'https://example.com',title:{unrecognized:true},snippet:{opaque:true}}]}));
});

test('streamed plan, indexed reasoning, progress and final native items remain authoritative',async()=>{
 const {applyEvent}=await import('../src/history.js');let items=[];
 const event=(method,params)=>{items=applyEvent(items,{method,params:{threadId:'t',turnId:'turn',...params}});};
 event('item/reasoning/summaryTextDelta',{itemId:'r',summaryIndex:1,delta:'Second'});event('item/reasoning/summaryTextDelta',{itemId:'r',summaryIndex:0,delta:'First'});event('item/reasoning/summaryTextDelta',{itemId:'r',summaryIndex:0,delta:'First'});
 assert.deepEqual(items[0].summary,['FirstFirst','Second']);event('item/completed',{item:{id:'r',type:'reasoning',summary:['Final'],content:[]}});assert.deepEqual(items[0].summary,['Final']);
 event('item/plan/delta',{itemId:'p',delta:'partial'});event('item/completed',{item:{id:'p',type:'plan',text:'Authoritative'}});assert.equal(items.find(i=>i.id==='p').text,'Authoritative');
 event('turn/plan/updated',{plan:[{step:'Read',status:'in_progress'}]});event('turn/plan/updated',{plan:[{step:'Read',status:'completed'}]});assert.equal(items.filter(i=>i.type==='turnPlan').length,1);
 event('item/mcpToolCall/progress',{itemId:'m',message:'正在查询'});assert.equal(items.find(i=>i.id==='m').progressMessage,'正在查询');
 event('item/completed',{item:{id:'m',type:'mcpToolCall',tool:'query',status:'completed',result:{content:[]}}});assert.equal(items.find(i=>i.id==='m').progressMessage,undefined);
 event('item/started',{item:{id:'f',type:'fileChange',status:'inProgress',changes:[]}});event('item/fileChange/patchUpdated',{itemId:'f',changes:[{path:'test.js',kind:{type:'add'},diff:'+test'}]});assert.equal(items.find(i=>i.id==='f').changes[0].path,'test.js');
 assert.match(render(Item,{item:{id:'plan',type:'turnPlan',plan:[{step:'处理',status:'inProgress'}]}}),/◉/);
 const {unwrapItem}=await import('../src/history.js');assert.equal(unwrapItem({item:{id:'c'},startedAtMs:100,completedAtMs:300}).completedAtMs,300);
});

test('agent history uses model catalog source labels and never shows the invocation alias',()=>{
 const id='forge-source/'+'a'.repeat(24)+'/'+Buffer.from('gpt-6.2-sol').toString('base64url');
 const html=render(Item,{models:[{id,model:id,displayName:'工作 · 上海 · gpt-6.2-sol',modelSource:{id:'a'.repeat(24),name:'工作 · 上海',model:'gpt-6.2-sol'}}],item:{id:'agent-model',type:'collabAgentToolCall',tool:'spawnAgent',status:'completed',receiverThreadIds:['B'],agentsStates:{B:{status:'completed'}},model:id}});
 assert.match(html,/工作 · 上海 · gpt-6.2-sol/);assert.doesNotMatch(html,/forge-source\//);
});

test('native file citations and transfer links display compact filenames without leaking local paths',()=>{
 const ref='C:/Users/demo/.codex/forge-web/transfers/abcd/files/HL-T 03 中文.pdf';
 for(const prefix of [':','::']){
  const tag=prefix+'codex-file-citation{path="'+ref+'" purpose="source"}';
  const html=render(RichText,{text:'**来源** '+tag+' 和 '+tag});
  assert.equal(html.match(/HL-T 03 中文.pdf/g)?.length,2);
  assert.match(html,/<strong>来源/);assert.doesNotMatch(html,/codex-file-citation|Users|transfers/);
  assert.match(render(RichText,{text:tag}),/data-citation="0"/);
  assert.match(render(RichText,{text:'`'+tag+'`'}),/codex-file-citation/);
 }
 const item={type:'userMessage',content:[{type:'text',text:'请看这两份资料 <a>'},...['图纸 [1].pdf','图纸二.pdf'].map(name=>({type:'text',text:'本机文件：['+name.replace(/[\[\]]/g,'\\$&')+'](<'+encodeURI(ref)+'>)'}))]};
 const html=render(Item,{item});
 assert.match(html,/请看这两份资料 &lt;a&gt;/);
 assert.match(html,/图纸 \[1\].pdf/);assert.match(html,/图纸二.pdf/);
 assert.doesNotMatch(html,/Users|transfers|%E|本机文件/);
 assert.match(render(Item,{item:{type:'userMessage',text:'普通的 [文字](https://example.org)'}}),/\[文字\]/);
});

test('conversation images begin as ordered thumbnails and preserve text between sets',()=>{
 const url='data:image/png;base64,AAAA',other='data:image/png;base64,BBBB';
 const html=render(Item,{item:{type:'userMessage',id:'user',content:[{type:'image',url},{type:'input_image',image_url:{url:other}}]}});
 assert.match(html,/class="user-images"/);
 assert.equal((html.match(/media-thumb/g)||[]).length,2);
 assert(html.indexOf(url)<html.indexOf(other));
 const message=render(RichText,{text:'![one]('+url+')\n\n![two]('+other+')\ntext ![inline]('+other+')'});
 assert.match(message,/alt="one".*?<\/figure><figure.*?alt="two".*?text <span data-inline-media="0"/);
 assert.equal((message.match(/media-thumb/g)||[]).length,2);
 assert.doesNotMatch(message,/dialog|media-expanded/);
 const generated=render(Item,{item:{id:'g',type:'imageGeneration',result:url,status:'completed'}});
 assert.match(generated,/generation-card.*media-thumb/);
});
