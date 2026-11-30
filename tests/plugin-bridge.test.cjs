const {test}=require('node:test'),assert=require('node:assert/strict');
test('SDK panels.close replies then closes only the current panel without a native call',async()=>{
 const {handleLocalPanelRequest}=await import('../src/plugin-bridge.js');const events=[];
 const handlers={reply:result=>events.push(['reply',result]),close:()=>events.push(['close']),mode:value=>events.push(['mode',value])};
 assert.equal(handleLocalPanelRequest({bridge:'sdk',panelId:'main'},{method:'panels.close',args:{id:'main'}},handlers),true);
 assert.deepEqual(events,[['reply',{closed:true}],['close']]);events.length=0;
 for(const args of [{id:'other'},{}])assert.throws(()=>handleLocalPanelRequest({bridge:'sdk',panelId:'main'},{method:'panels.close',args},handlers),{code:'PANEL_MISMATCH'});
 assert.deepEqual(events,[]);
 assert.equal(handleLocalPanelRequest({bridge:'sdk',panelId:'main'},{method:'storage.get',args:{key:'text'}},handlers),false);
 assert.equal(handleLocalPanelRequest({bridge:'fastCanvas'},{method:'mode',args:{mode:'expanded'}},handlers),true);
 assert.deepEqual(events,[['mode','expanded'],['reply',{mode:'expanded'}]]);
});
test('local close is available to SDK while all native capability denials stay intact',async()=>{
 const {localPanelCapabilities}=await import('../src/plugin-bridge.js');
 const original={version:7,denied:{'panels.close':'desktop','panels.open':'desktop','shell.exec':'forbidden'}};
 assert.deepEqual(localPanelCapabilities(original),{version:7,denied:{'panels.open':'desktop','shell.exec':'forbidden'}});
 assert.equal(original.denied['panels.close'],'desktop');
});
