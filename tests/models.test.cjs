const {test}=require('node:test'),assert=require('node:assert/strict');
const alias=(source,model)=>'forge-source/'+source+'/'+Buffer.from(model).toString('base64url');
const a='a'.repeat(24),b='b'.repeat(24),base='gpt-6.2-sol';
const model=(id,name,extra={})=>({id,model:id,displayName:name,...extra});
const entries=[model(base,'GPT Sol'),model(alias(a,base),'工作 · 上海 · '+base,{modelSource:{id:a,name:'工作 · 上海',model:base}}),model(alias(b,base),'备用 · '+base,{modelSource:{id:b,name:'备用',model:base}})];
test('model sources preserve unique invocation aliases and readable names, including separators in source names',async()=>{
 const {modelGroups,modelLabel,modelId}=await import('../src/models.js');
 const groups=modelGroups(entries);assert.equal(groups.length,3);assert.deepEqual(groups.map(g=>g.name),['默认来源','工作 · 上海','备用']);
 assert.equal(modelId(groups[1].models[0]),alias(a,base));assert.equal(modelId(groups[2].models[0]),alias(b,base));assert.notEqual(groups[1].id,groups[2].id);
 assert.equal(modelLabel(alias(a,base),entries),'工作 · 上海 · '+base);assert.equal(modelLabel(base,entries),'GPT Sol');
});
test('duplicate source names stay distinguishable and hidden models do not populate the menu',async()=>{
 const {modelGroups}=await import('../src/models.js');const data=entries.map(m=>m.modelSource?{...m,modelSource:{...m.modelSource,name:'同名'}}:m);
 const groups=modelGroups([...data,model('hidden','隐藏',{hidden:true})]);assert.notEqual(groups[1].name,groups[2].name);assert(groups[1].name.startsWith('同名'));assert(groups[2].name.startsWith('同名'));assert.equal(groups[0].models.length,1);
});
test('legacy catalogs remain a single default group and alias-only catalogs have display-only fallback names',async()=>{
 const {modelGroups,modelLabel}=await import('../src/models.js');assert.equal(modelGroups(entries.slice(0,1)).length,1);
 const legacy=entries.map(({modelSource,...entry})=>entry);assert.equal(modelGroups(legacy)[1].name,'工作 · 上海');assert.equal(modelLabel(alias(a,base),[]),'来源 aaaaaa · '+base);assert.equal(modelLabel('other-model',[]),'other-model');
});
test('model switch retains supported effort and speed; incompatible capabilities use target defaults',async()=>{
 const {modelSettings}=await import('../src/models.js');
 const flexible=model(alias(a,base),'工作',{defaultReasoningEffort:'low',supportedReasoningEfforts:[{reasoningEffort:'low'},{reasoningEffort:'high'}],serviceTiers:[{id:'priority',name:'Fast'}]});
 assert.deepEqual(modelSettings(flexible,{effort:'high',tier:'priority'}),{model:alias(a,base),effort:'high',tier:'priority'});
 const limited=model(alias(b,base),'备用',{defaultReasoningEffort:'low',supportedReasoningEfforts:[{reasoningEffort:'low'}],additionalSpeedTiers:[]});
 assert.deepEqual(modelSettings(limited,{effort:'high',tier:'priority'}),{model:alias(b,base),effort:'low',tier:'default'});
});

test('non-GPT source models retain every advertised reasoning level, including none, and respect per-model limits',async()=>{
 const {modelSettings}=await import('../src/models.js');
 const levels=['none','minimal','low','medium','high','xhigh','max','ultra'];
 const full=model(alias(a,'vendor-model'),'工作 · vendor-model',{defaultReasoningEffort:'medium',supportedReasoningEfforts:levels.map(reasoningEffort=>({reasoningEffort}))});
 for(const effort of levels)assert.deepEqual(modelSettings(full,{effort,tier:'default'}),{model:full.model,effort,tier:'default'});
 const limited={...full,model:alias(b,'vendor-model'),supportedReasoningEfforts:[{reasoningEffort:'low'},{reasoningEffort:'medium'},{reasoningEffort:'high'}]};
 assert.equal(modelSettings(limited,{effort:'ultra',tier:'default'}).effort,'medium');
 assert.equal(modelSettings(limited,{effort:'high',tier:'default'}).effort,'high');
 const none={...full,defaultReasoningEffort:'none',supportedReasoningEfforts:[{reasoningEffort:'none'}]};
 assert.equal(modelSettings(none,{effort:'high',tier:'default'}).effort,'none');
});
