const {test}=require('node:test'),assert=require('node:assert/strict');
test('slash command matching preserves file paths and plain text',async()=>{
 const {parseSlash,commands,filterCommands}=await import('../src/slash.js');
 for(const text of ['https://example.org','/tmp/中文.pdf','//share','正文 /model','/etc/config','/home foo'])assert.equal(parseSlash(text),null);
 assert.equal(parseSlash('/GOAL  完成任务\n并测试').args,'完成任务\n并测试');
 assert.equal(parseSlash('/model ').hasSpace,true);
 assert.equal(filterCommands(commands,'思考')[0].id,'reasoning');
 assert.equal(filterCommands(commands,'com')[0].id,'compact');
});
test('menu respects host capabilities, running turns, model support and loaded threads',async()=>{
 const {availableCommands,commands,usageLines}=await import('../src/slash.js');
 const ids=ctx=>availableCommands(ctx).map(c=>c.id),methods=commands.map(c=>c.method).filter(Boolean);
 assert(!ids({}).includes('review'));assert(!ids({methods}).includes('compact'));
 assert(!ids({methods,threadId:'a',active:true}).includes('goal'));
 assert(!ids({methods,threadId:'a',active:true}).includes('compact'));
 assert(!ids({methods}).includes('persistent'));
 assert.equal(ids({methods,threadId:'a',canPersist:true}).length,commands.length);
 assert.match(usageLines({rateLimits:{primary:{usedPercent:44,windowDurationMins:300}}})[0],/5 小时.*44%/);
});
