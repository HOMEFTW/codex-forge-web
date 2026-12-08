import fs from 'node:fs';
import path from 'node:path';
import {build} from 'esbuild';
const root=path.resolve(import.meta.dirname,'..');
const out=path.resolve(root,process.env.FORGE_WEB_BUILD_DIR||'dist');
for(const dir of ['web','plugin','relay'])fs.mkdirSync(path.join(out,dir),{recursive:true});
const webBuild=await build({entryPoints:[path.join(root,'src/App.jsx')],bundle:true,minify:true,outfile:path.join(out,'web/app.js'),format:'iife',target:['es2022'],define:{'process.env.NODE_ENV':'"production"'},legalComments:'none',metafile:true});
for(const name of ['index.html','favicon.svg'])fs.copyFileSync(path.join(root,'src',name),path.join(out,'web',name));
for(const name of ['render.html','render.css','plugin-frame.html'])fs.copyFileSync(path.join(root,'src',name),path.join(out,'web',name));
fs.copyFileSync(path.join(root,'deploy','codex-models.json'),path.join(out,'relay','codex-models.json'));
await build({entryPoints:[path.join(root,'src/plugin-frame.js')],bundle:true,minify:true,outfile:path.join(out,'web/plugin-frame.js'),format:'iife',target:['es2022'],legalComments:'none'});
await build({entryPoints:[path.join(root,'src/render-frame.js')],bundle:true,minify:true,outfile:path.join(out,'web/render.js'),format:'iife',target:['es2022'],legalComments:'none'});
const diagramBuild=await build({entryPoints:[path.join(root,'src/mermaid-entry.js')],bundle:true,minify:true,outfile:path.join(out,'web/mermaid.js'),format:'iife',target:['es2022'],legalComments:'eof',metafile:true});
await build({entryPoints:[path.join(root,'plugin/backend.cjs')],bundle:true,platform:'node',format:'cjs',outfile:path.join(out,'plugin/backend.cjs'),external:['bufferutil','utf-8-validate'],target:'node22',legalComments:'none'});
fs.copyFileSync(path.join(root,'plugin/plugin.json'),path.join(out,'plugin/plugin.json'));
const panelScript=fs.readFileSync(path.join(root,'plugin/panel.js'),'utf8').replace(/<\/script/gi,'<\\/script');
const panel=fs.readFileSync(path.join(root,'plugin/panel.html'),'utf8').replace('<script src="panel.js"></script>',`<script>${panelScript}</script>`);
fs.writeFileSync(path.join(out,'plugin/panel.html'),panel);
if(fs.existsSync(path.join(out,'plugin/panel.js')))fs.unlinkSync(path.join(out,'plugin/panel.js'));
await build({entryPoints:[path.join(root,'relay/server.cjs')],bundle:true,platform:'node',format:'cjs',outfile:path.join(out,'relay/server.cjs'),external:['bufferutil','utf-8-validate'],target:'node22',legalComments:'none'});
await build({entryPoints:[path.join(root,'relay/codex-runner.cjs')],bundle:true,platform:'node',format:'cjs',outfile:path.join(out,'relay/codex-runner.cjs'),external:['bufferutil','utf-8-validate'],target:'node22',legalComments:'none'});
const licenseFiles={'punycode.js':'LICENSE-MIT.txt','uc.micro':'LICENSE.txt'};
const notices=names=>names.map(name=>`=== ${name} ===\n\n${fs.readFileSync(path.join(root,'node_modules',name,licenseFiles[name]||'LICENSE'),'utf8')}\n`).join('\n');
for(const dir of ['plugin','relay'])fs.writeFileSync(path.join(out,dir,'THIRD-PARTY-NOTICES.txt'),notices(['ws']));
const packages=new Set();
for(const input of [...Object.keys(webBuild.metafile.inputs),...Object.keys(diagramBuild.metafile.inputs)]){
 const match=/^(.*node_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(input.replaceAll('\\','/'));if(match)packages.add(match[1]);
}
const webNotices=[...packages].sort().map(folder=>{
 const directory=path.resolve(root,folder),pkg=JSON.parse(fs.readFileSync(path.join(directory,'package.json'),'utf8'));
 const licenses=fs.readdirSync(directory,{withFileTypes:true}).filter(entry=>entry.isFile()&&/^(?:licen[cs]e|copying|notice)(?:[.-]|$)/i.test(entry.name));
 if(!licenses.length)throw Error(`Missing bundled license for ${pkg.name}`);
 return `=== ${pkg.name} ${pkg.version} (${pkg.license||'see license'}) ===\n\n`+licenses.map(file=>fs.readFileSync(path.join(directory,file.name),'utf8')).join('\n')+'\n';
}).join('\n');
fs.writeFileSync(path.join(out,'web/THIRD-PARTY-NOTICES.txt'),webNotices);
console.log('Built web, built-in plugin and relay.');
