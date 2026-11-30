const {test}=require('node:test'),assert=require('node:assert/strict');
test('delegation envelope follows native escaping and keeps literal XML examples visible',async()=>{
 const {delegation,sentThreadMessage}=await import('../src/thread-message.js');
 const wrap=input=>'<codex_delegation><source_thread_id>A</source_thread_id><input>'+input+'</input></codex_delegation>';
 assert.deepEqual(delegation(wrap('hello &lt;x&gt; &amp;lt;')),{threadId:'A',text:'hello <x> &lt;'});
 assert.deepEqual(delegation(wrap('<codex_delegation_content version="1"><source_orbit_id>orbit</source_orbit_id><task>请继续 &amp; 确认</task></codex_delegation_content>')),{threadId:'A',text:'请继续 & 确认'});
 assert.equal(delegation(wrap('<literal-code>')),null);assert.equal(delegation('```xml\n'+wrap('example')+'\n```'),null);
 assert.equal(delegation(wrap('<codex_delegation_content version="1"><source_orbit_id>o</source_orbit_id><task>x</task></codex_delegation_content>').replace('<input>','<source_orbit_id>duplicate</source_orbit_id><input>')),null);
 assert.equal(sentThreadMessage({type:'mcpToolCall',tool:'read_thread',arguments:{threadId:'A',prompt:'not a send'}}),null);
});
