const hostConfig=require('../../codex-forge/forge.config.json');
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const hostRoot=path.resolve(__dirname,'../../codex-forge');
const {ForgeRegistry}=require(path.join(hostRoot,'runtime/forge-registry.cjs'));
const {pluginResponse}=require(path.join(hostRoot,'runtime/forge-content.cjs'));
test('built distribution contains exactly the current web, plugin and relay files',()=>{
 const dist=path.resolve(__dirname,'../dist');
 const expected={
  plugin:['THIRD-PARTY-NOTICES.txt','backend.cjs','panel.html','plugin.json'],
  relay:['THIRD-PARTY-NOTICES.txt','server.cjs'],
  web:['THIRD-PARTY-NOTICES.txt','app.css','app.js','favicon.svg','index.html','mermaid.js','plugin-frame.html','plugin-frame.js','render.css','render.html','render.js'],
 };
 assert.deepEqual(fs.readdirSync(dist).sort(),Object.keys(expected));
 for(const [directory,files] of Object.entries(expected))assert.deepEqual(fs.readdirSync(path.join(dist,directory)).sort(),files,directory);
 const {version}=require('../package.json');
 assert(fs.readFileSync(path.join(dist,'web/index.html'),'utf8').includes(`<meta name="codex-forge-web-version" content="${version}">`));
});
test('built-in API7 package renders through real Forge CSP with inline panel script and starts disabled',async t=>{
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'forge-web-manifest-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const bundledRoot=path.join(root,'bundled'),plugin=path.join(bundledRoot,'forge.web-chat');fs.mkdirSync(bundledRoot);
 fs.cpSync(path.resolve(__dirname,'../dist/plugin'),plugin,{recursive:true});
 const registry=new ForgeRegistry({root:path.join(root,'data'),bundledRoot,versions:{forge:hostConfig.version,codex:hostConfig.codexVersion,apiVersion:hostConfig.apiVersion}});
 assert.equal(registry.status('forge.web-chat').enabled,false);
 registry.setEnabled('forge.web-chat',true);registry.recordReview('forge.web-chat');
 const response=pluginResponse(registry,'codex-forge://plugin/forge.web-chat/main');
 assert.equal(response.status,200);assert.match(response.headers.get('content-security-policy'),/script-src 'unsafe-inline'/);
 const html=await response.text();assert.doesNotMatch(html,/<script\s+src=/i);assert.match(html,/backend\.call\('status'\)/);assert.match(html,/hostApiVersion/);
 assert.equal(registry.get('forge.web-chat').manifest.apiVersion,7);
});
